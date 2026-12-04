import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import { dist, pool } from './db.js';

const app = express();
const port = Number(process.env.PORT || 8000);
const languages = new Set(['en', 'pt-BR']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const oauth = new OAuth2Client();
const apiLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false,
  skip: (req) => !req.path.startsWith('/api/') });
app.set('trust proxy', process.env.FOLIO_RENDER_EDGE === '1' ? 1 : false);
app.use(express.json({ limit: '32kb' }));
app.use(apiLimit);

function fail(status, message) { const error = new Error(message); error.status = status; throw error; }
function lang(value) { if (!languages.has(value)) fail(400, 'Unsupported language. Choose en or pt-BR.'); return value; }
function integer(value, fallback, name) {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 2_147_483_647) fail(400, `${name} must be a positive integer.`);
  return parsed;
}
function cookie(req, name) {
  const raw = req.headers.cookie || '';
  const value = raw.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
}
function setCookie(res, req, name, value, age) {
  const secure = req.secure || process.env.FOLIO_RENDER_EDGE === '1' ? '; Secure' : '';
  res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure}`);
}
const hash = (value) => crypto.createHash('sha256').update(value).digest();
async function currentProfile(client, req) {
  const token = cookie(req, 'folio_session');
  if (!token) return null;
  const { rows } = await client.query(`SELECT p.id,p.email FROM profiles p JOIN account_sessions s ON s.profile_id=p.id
    WHERE s.token_hash=$1 AND s.expires_at>now()`, [hash(token)]);
  return rows[0] || null;
}
async function currency(client, country) {
  if (typeof country !== 'string') fail(400, 'A country code is required.');
  const { rows } = await client.query('SELECT currency FROM markets WHERE country=$1', [country]);
  if (!rows[0]) fail(400, 'Unsupported country.');
  return rows[0].currency;
}
async function transaction(fn) {
  const client = await pool.connect();
  try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
function bearer(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!match || !uuid.test(match[1])) fail(401, 'A cart bearer token is required.');
  return match[1];
}
async function lockCart(client, id) { await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [id]); }
const fields = `SELECT b.id,b.author,b.genre,t.title,t.description,o.cents,o.stock,m.currency`;
const from = ` FROM offers o JOIN books b ON b.id=o.book_id JOIN book_translations t ON t.book_id=b.id AND t.language=$2 JOIN markets m ON m.country=o.country WHERE o.country=$1`;

async function quote(client, id, country, language, curr) {
  const { rows } = await client.query(`SELECT c.book_id AS id,c.quantity,b.author,t.title,o.cents,o.stock
    FROM cart_items c JOIN books b ON b.id=c.book_id JOIN book_translations t ON t.book_id=b.id AND t.language=$1
    LEFT JOIN offers o ON o.book_id=b.id AND o.country=$2 WHERE c.cart_id=$3 ORDER BY b.display_order,b.id`, [language,country,id]);
  let totalCents = 0;
  for (const line of rows) {
    const eligible = line.stock !== null && line.stock >= line.quantity;
    line.lineCents = eligible ? line.quantity * line.cents : null;
    if (eligible) totalCents += line.lineCents;
  }
  return { country, currency: curr, items: rows, totalCents, canReview: rows.length > 0 && rows.every((row) => row.lineCents !== null) };
}
async function confirmation(client, id) {
  const { rows: orders } = await client.query("SELECT id,country,currency,request_payload->>'demoWallet' AS \"demoWallet\" FROM orders WHERE id=$1", [id]);
  if (!orders[0]) fail(404, 'Order not found.');
  const order = orders[0]; if (!order.demoWallet) delete order.demoWallet;
  const { rows: items } = await client.query('SELECT book_id AS "bookId",title,quantity,unit_cents AS "unitCents" FROM order_items WHERE order_id=$1 ORDER BY book_id', [id]);
  return { ...order, items, totalCents: items.reduce((sum, item) => sum + item.quantity * item.unitCents, 0) };
}

app.get(['/','/index.html'], async (_req,res,next) => { try { res.type('html').send((await fs.readFile(path.join(dist,'index.html'),'utf8')).replace('data-catalog="catalog.json"','data-catalog="/api/books"')); } catch(e) { next(e); } });
app.get('/privacy.html', async (_req,res,next) => { try { res.type('html').send((await fs.readFile(path.join(dist,'privacy.html'),'utf8')).replace('data-mode="preview"','data-mode="api"')); } catch(e) { next(e); } });
app.get('/cart.html', async (_req,res,next) => { try { res.type('html').send((await fs.readFile(path.join(dist,'cart.html'),'utf8')).replace('data-catalog="catalog.json"','data-catalog="/api/books"')); } catch(e) { next(e); } });
app.use(express.static(dist, { index: false }));

app.get(['/api/books','/api/books/:bookId'], async (req,res,next) => {
  try {
    const { country='US', language='en' } = req.query; lang(language);
    const result = await transaction(async (client) => {
      const curr = await currency(client,country);
      if (req.params.bookId) {
        const { rows } = await client.query(fields+from+' AND b.id=$3', [country,language,req.params.bookId]);
        if (!rows[0]) fail(404,'Book unavailable in this country.');
        return { ...rows[0], country };
      }
      const page=integer(req.query.page,1,'page'), pageSize=Math.min(integer(req.query.pageSize,20,'pageSize'),50);
      const values=[country,language]; let where='';
      if (req.query.q?.trim()) { values.push(req.query.q.trim()); where+=` AND (strpos(lower(t.title),lower($${values.length}))>0 OR strpos(lower(b.author),lower($${values.length}))>0)`; }
      if (req.query.genre) { values.push(req.query.genre); where+=` AND b.genre=$${values.length}`; }
      const sort={featured:'b.display_order',title:'t.title',price:'o.cents'}[req.query.sort||'featured'];
      if (!sort) fail(400,'Unknown sort option.');
      const total=(await client.query('SELECT count(*) AS total'+from+where,values)).rows[0].total;
      const paging=[...values,pageSize,(page-1)*pageSize];
      const books=(await client.query(fields+from+where+` ORDER BY ${sort},b.id LIMIT $${values.length+1} OFFSET $${values.length+2}`,paging)).rows;
      return { books,total,country,currency:curr,page,pageSize };
    });
    res.json(result);
  } catch(error) { next(error); }
});

app.get('/api/cart', async (req,res,next) => {
  try { const id=bearer(req), country=req.query.country||'US', language=lang(req.query.language||'en');
    const data=await transaction(async(client)=>{ const curr=await currency(client,country);const result=await quote(client,id,country,language,curr);result.account=await currentProfile(client,req);return result;});
    res.set('Cache-Control','private, no-store').json(data);
  } catch(e) { next(e); }
});
app.put('/api/cart/items/:bookId', async(req,res,next)=>{
  try { const id=bearer(req), country=req.query.country||'US', language=lang(req.query.language||'en');
    const result=await transaction(async(client)=>{ const curr=await currency(client,country);const body=req.body;
      if (!body||Object.keys(body).sort().join(',')!=='previousQuantity,quantity') fail(400,'Provide quantity and previousQuantity.');
      const {quantity,previousQuantity:previous}=body;
      if (![quantity,previous].every((n)=>Number.isInteger(n)&&n>=0&&n<=999)) fail(400,'Quantities must be integers from 0 to 999.');
      await lockCart(client,id);
      const current=(await client.query('SELECT quantity FROM cart_items WHERE cart_id=$1 AND book_id=$2',[id,req.params.bookId])).rows[0]?.quantity||0;
      if(current!==previous) fail(409,'Cart quantity changed. Refresh the cart.');
      if(quantity===0) await client.query('DELETE FROM cart_items WHERE cart_id=$1 AND book_id=$2',[id,req.params.bookId]);
      else { if(quantity>current){const stock=(await client.query('SELECT stock FROM offers WHERE country=$1 AND book_id=$2',[country,req.params.bookId])).rows[0]?.stock;
        if(stock===undefined||quantity>stock) fail(409,'The selected market cannot supply that quantity.');
        if(!current&&Number((await client.query('SELECT count(*) FROM cart_items WHERE cart_id=$1',[id])).rows[0].count)>=50) fail(409,'The cart can hold up to 50 distinct books.'); }
        await client.query(`INSERT INTO cart_items(cart_id,book_id,quantity) VALUES($1,$2,$3) ON CONFLICT(cart_id,book_id) DO UPDATE SET quantity=excluded.quantity,updated_at=now()`,[id,req.params.bookId,quantity]); }
      const data=await quote(client,id,country,language,curr);data.account=await currentProfile(client,req);return data;
    });res.set('Cache-Control','private, no-store').json(result);
  }catch(e){next(e);}
});

function normalizeOrder(body) {
  if(!body||typeof body!=='object'||Array.isArray(body)) fail(400,'Provide a JSON checkout object.');
  if(Object.keys(body).some((key)=>!['country','currency','language','items','demoBuyer','demoWallet'].includes(key))) fail(400,'Unknown checkout field.');
  if(typeof body.country!=='string'||typeof body.currency!=='string'||!Array.isArray(body.items)||body.items.length<1||body.items.length>50) fail(400,'Provide country, currency, and between 1 and 50 line items.');
  const seen=new Set();const items=body.items.map((item)=>{if(!item||Object.keys(item).some((k)=>!['bookId','quantity','expectedUnitCents'].includes(k))||typeof item.bookId!=='string'||!item.bookId||item.bookId.length>100||seen.has(item.bookId)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>999||!Number.isInteger(item.expectedUnitCents)||item.expectedUnitCents<0)fail(400,'Invalid order item.');seen.add(item.bookId);return {bookId:item.bookId,quantity:item.quantity,expectedUnitCents:item.expectedUnitCents};}).sort((a,b)=>a.bookId.localeCompare(b.bookId));
  const payload={country:body.country,currency:body.currency,language:lang(body.language||'en'),items};
  if(body.demoWallet!==undefined){if(!['paypal','mercado-pago'].includes(body.demoWallet)||body.demoWallet==='mercado-pago'&&body.country!=='BR')fail(400,'Unsupported demo wallet.');payload.demoWallet=body.demoWallet;}
  if(body.demoBuyer!==undefined)payload.demoBuyer=body.demoBuyer;return payload;
}
app.post('/api/orders',rateLimit({windowMs:60_000,limit:8,standardHeaders:true,legacyHeaders:false}),async(req,res,next)=>{
  try { const key=req.get('Idempotency-Key');if(!uuid.test(key||''))fail(400,'Provide a UUID Idempotency-Key header.');const payload=normalizeOrder(req.body);
    const cartId=req.get('Authorization')?bearer(req):null;if(cartId)payload.cartId=cartId;
    const result=await transaction(async(client)=>{const curr=await currency(client,payload.country);if(curr!==payload.currency)fail(409,'Currency changed. Review the selected market.');
      const profile=await currentProfile(client,req),profileId=profile?.id||null,expected=req.get('Folio-Checkout-Account');
      if(expected!==undefined&&expected!==(profileId||'guest'))fail(409,'Your sign-in changed. Review the cart again.');
      const id=crypto.randomUUID();const inserted=await client.query(`INSERT INTO orders(id,attempt_key,request_payload,country,currency,profile_id) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(attempt_key) DO NOTHING RETURNING id`,[id,key,payload,payload.country,curr,profileId]);
      if(!inserted.rowCount){const prior=(await client.query('SELECT id,request_payload,profile_id FROM orders WHERE attempt_key=$1',[key])).rows[0];if(!isDeepStrictEqual(prior.request_payload,payload)||prior.profile_id!==profileId)fail(409,'This checkout key was used for a different order.');return {body:await confirmation(client,prior.id),status:200};}
      if(payload.demoBuyer!==undefined)fail(400,'Review this cart again in the current storefront.');
      if(cartId){await lockCart(client,cartId);const rows=(await client.query('SELECT book_id,quantity FROM cart_items WHERE cart_id=$1',[cartId])).rows;const reviewed=Object.fromEntries(payload.items.map((item)=>[item.bookId,item.quantity]));if(JSON.stringify(Object.entries(reviewed).sort())!==JSON.stringify(rows.map((r)=>[r.book_id,r.quantity]).sort()))fail(409,'Cart contents changed. Review the cart again.');}
      for(const item of payload.items){const offer=(await client.query(fields+from+' AND b.id=$3 FOR UPDATE OF o',[payload.country,payload.language,item.bookId])).rows[0];if(!offer)fail(409,`${item.bookId} is unavailable in this country. Remove it from your cart.`);if(offer.cents!==item.expectedUnitCents)fail(409,`The price of ${item.bookId} changed. Refresh your cart.`);if(offer.stock<item.quantity)fail(409,`Only ${offer.stock} units of ${item.bookId} remain. Adjust your cart.`);await client.query('UPDATE offers SET stock=stock-$1 WHERE country=$2 AND book_id=$3',[item.quantity,payload.country,item.bookId]);await client.query('INSERT INTO order_items VALUES($1,$2,$3,$4,$5)',[id,item.bookId,offer.title,item.quantity,offer.cents]);}
      if(cartId)await client.query('DELETE FROM cart_items WHERE cart_id=$1',[cartId]);return {body:await confirmation(client,id),status:201};
    });res.set('Cache-Control','private, no-store').status(result.status).json(result.body);
  }catch(e){next(e);}
});

app.get('/api/cart/orders',async(req,res,next)=>{try{const id=bearer(req),page=integer(req.query.page,1,'page');const result=await transaction(async(client)=>{const profile=await currentProfile(client,req);const rows=(await client.query(`SELECT id,created_at AS "createdAt",country,currency FROM orders WHERE ((profile_id IS NULL AND request_payload->>'cartId'=$1) OR profile_id=$2) ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET $3`,[id,profile?.id||null,(page-1)*20])).rows;return {orders:rows.slice(0,20),hasMore:rows.length>20};});res.set('Cache-Control','private, no-store').json(result);}catch(e){next(e);}});
app.get('/api/orders/:orderId',async(req,res,next)=>{try{if(!uuid.test(req.params.orderId))fail(404,'Order not found.');const result=await transaction(async(client)=>{const profile=await currentProfile(client,req);const visible=await client.query('SELECT 1 FROM orders WHERE id=$1 AND (profile_id IS NULL OR profile_id=$2)',[req.params.orderId,profile?.id||null]);if(!visible.rowCount)fail(404,'Order not found.');return confirmation(client,req.params.orderId);});res.set('Cache-Control','private, no-store').json(result);}catch(e){next(e);}});

function emailAddress(value){if(typeof value!=='string')fail(400,'Invalid email address.');const email=value.trim().toLowerCase();if(email.length>254||!/^[^@\s\x00-\x1f]+@[^@\s\x00-\x1f]+\.[^@\s\x00-\x1f]+$/.test(email))fail(400,'Invalid email address.');return email;}
async function signIn(client,req,res,profile){const previous=cookie(req,'folio_session');if(previous)await client.query('DELETE FROM account_sessions WHERE token_hash=$1',[hash(previous)]);const token=crypto.randomBytes(32).toString('base64url');await client.query("INSERT INTO account_sessions VALUES($1,$2,now()+interval '7 days')",[hash(token),profile.id]);setCookie(res,req,'folio_session',token,604800);setCookie(res,req,'folio_google_nonce','',0);return {email:profile.email};}
app.get('/api/account',async(req,res,next)=>{try{const result=await transaction(async(client)=>{const profile=await currentProfile(client,req);const clientId=process.env.GOOGLE_CLIENT_ID;const nonce=clientId&&!profile?(cookie(req,'folio_google_nonce')||crypto.randomBytes(32).toString('base64url')):null;return {email:profile?.email||null,googleClientId:clientId||null,nonce};});if(result.nonce)setCookie(res,req,'folio_google_nonce',result.nonce,600);res.set('Cache-Control','no-store').json(result);}catch(e){next(e);}});
app.post('/api/account/:action',rateLimit({windowMs:60_000,limit:10,standardHeaders:true,legacyHeaders:false}),async(req,res,next)=>{try{const {action}=req.params,body=req.body;if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Invalid account request.');const result=await transaction(async(client)=>{
  if(['signup','login'].includes(action)){const email=emailAddress(body.email),password=body.password;if(typeof password!=='string'||password.length<1||password.length>256)fail(400,'Invalid password.');let profile;
    if(action==='signup'){if(password.length<12)fail(400,'Password must contain at least 12 characters.');const salt=crypto.randomBytes(16).toString('hex');const passwordHash=`scrypt:32768:8:1$${salt}$${crypto.scryptSync(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex')}`;const row=await client.query('INSERT INTO profiles(id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,email',[crypto.randomUUID(),email,passwordHash]);profile=row.rows[0];if(!profile)fail(409,'An account already uses this email.');}
    else{profile=(await client.query('SELECT id,email,password_hash FROM profiles WHERE email=$1',[email])).rows[0];const dummy='scrypt:32768:8:1$00000000000000000000000000000000$'+Buffer.alloc(64).toString('hex');const stored=profile?.password_hash||dummy;const [method,salt,encoded]=stored.split('$');const params=/^scrypt:(\d+):(\d+):(\d+)$/.exec(method||'');let valid=false;if(params&&/^[0-9a-f]+$/i.test(encoded||'')&&encoded.length===128){const actual=crypto.scryptSync(password,salt,64,{N:Number(params[1]),r:Number(params[2]),p:Number(params[3]),maxmem:128*Number(params[1])*Number(params[2])+1024*1024});valid=crypto.timingSafeEqual(actual,Buffer.from(encoded,'hex'));}if(!valid||!profile?.password_hash)fail(401,'Email or password is incorrect.');}return await signIn(client,req,res,profile);}
  if(action==='google'){const clientId=process.env.GOOGLE_CLIENT_ID,credential=body.credential,nonce=cookie(req,'folio_google_nonce');if(!clientId)fail(503,'Google sign-in is unavailable.');if(!nonce||typeof credential!=='string')fail(401,'Google sign-in expired.');let claims;try{claims=await oauth.verifyIdToken({idToken:credential,audience:clientId});}catch{fail(401,'Google sign-in could not be verified.');}const payload=claims.getPayload();if(payload.nonce!==nonce||payload.email_verified!==true||!payload.sub)fail(401,'Google identity could not be verified.');const email=emailAddress(payload.email);await client.query('INSERT INTO profiles(id,email,google_subject) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[crypto.randomUUID(),email,payload.sub]);const profile=(await client.query('SELECT id,email FROM profiles WHERE google_subject=$1',[payload.sub])).rows[0];if(!profile)fail(409,'This email already has another sign-in method.');return await signIn(client,req,res,profile);}
  if(['logout','delete'].includes(action)){if(action==='delete'){const profile=await currentProfile(client,req);if(!profile)fail(401,'Sign in is required.');await client.query('DELETE FROM orders WHERE profile_id=$1',[profile.id]);await client.query('DELETE FROM profiles WHERE id=$1',[profile.id]);}else{const token=cookie(req,'folio_session')||'';await client.query('DELETE FROM account_sessions WHERE token_hash=$1',[hash(token)]);}setCookie(res,req,'folio_session','',0);setCookie(res,req,'folio_google_nonce','',0);return {email:null};}fail(404,'Unknown account action.');});res.set('Cache-Control','no-store').json(result);}catch(e){next(e);}});

const refHash=(reference)=>crypto.createHash('sha256').update(Buffer.from(reference.replaceAll('-',''),'hex')).digest('hex');
app.post('/api/privacy/requests',rateLimit({windowMs:3_600_000,limit:3,standardHeaders:true,legacyHeaders:false}),async(req,res,next)=>{try{if(!req.body||Object.keys(req.body).sort().join(',')!=='message,topic')fail(400,'Invalid request.');const {topic,message}=req.body;if(!['access','correction','deletion','objection','other'].includes(topic)||typeof message!=='string'||message.trim().length<1||message.trim().length>1000)fail(400,'Invalid request.');const reference=crypto.randomUUID();await pool.query('INSERT INTO privacy_requests(reference_hash,topic,message) VALUES($1,$2,$3)',[refHash(reference),topic,message.trim()]);res.set('Cache-Control','no-store').status(201).json({reference});}catch(e){next(e);}});
app.get('/api/privacy/requests/reply',rateLimit({windowMs:60_000,limit:10,standardHeaders:true,legacyHeaders:false}),async(req,res,next)=>{try{const auth=/^Bearer\s+(.+)$/i.exec(req.get('Authorization')||'');if(!auth||!uuid.test(auth[1]))fail(401,'Provide the private request reference.');const row=(await pool.query('SELECT reply FROM privacy_requests WHERE reference_hash=$1',[refHash(auth[1])])).rows[0];if(!row)fail(404,'Request not found.');res.set('Cache-Control','no-store').json({reply:row.reply});}catch(e){next(e);}});

app.get('/api/cart/data',rateLimit({windowMs:60_000,limit:4,standardHeaders:true,legacyHeaders:false}),async(req,res,next)=>{try{const id=bearer(req);const data=await transaction(async(client)=>{await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');const profile=await currentProfile(client,req);const cart=(await client.query('SELECT book_id,quantity FROM cart_items WHERE cart_id=$1',[id])).rows;const orders=(await client.query(`SELECT id,created_at FROM orders WHERE ((profile_id IS NULL AND request_payload->>'cartId'=$1) OR profile_id=$2) ORDER BY created_at DESC`,[id,profile?.id||null])).rows;for(const order of orders)Object.assign(order,await confirmation(client,order.id));return {email:profile?.email,cart,orders};});res.set('Cache-Control','private, no-store').json(data);}catch(e){next(e);}});
app.delete('/api/cart/data',rateLimit({windowMs:60_000,limit:4,standardHeaders:true,legacyHeaders:false}),async(req,res,next)=>{try{const id=bearer(req);await transaction(async(client)=>{const profile=await currentProfile(client,req);await lockCart(client,id);await client.query('DELETE FROM cart_items WHERE cart_id=$1',[id]);await client.query("DELETE FROM orders WHERE request_payload->>'cartId'=$1 AND (profile_id IS NULL OR profile_id=$2)",[id,profile?.id||null]);});res.status(204).end();}catch(e){next(e);}});

app.use((err,_req,res,_next)=>{if(res.headersSent)return;const status=err.status|| (err.code==='ECONNREFUSED'||err.code==='57P01'?503:500);if(status>=500)console.error(err);res.status(status).json({error:status===500?'Internal server error.':status===503?'Database temporarily unavailable.':err.message});});

const server=createServer(app).listen(port,'0.0.0.0',()=>console.log(`Folio listening on ${port}`));
async function expire(){try{await pool.query("DELETE FROM account_sessions WHERE expires_at<=now()");await pool.query("DELETE FROM privacy_requests WHERE created_at<=now()-interval '30 days'");await pool.query("DELETE FROM cart_items WHERE updated_at<=now()-interval '30 days'");await pool.query("DELETE FROM orders WHERE created_at<=now()-interval '30 days'");}catch(error){console.error('Demo data expiry failed',error);}}
const retention=setInterval(expire,3_600_000);retention.unref();
async function shutdown(){clearInterval(retention);server.close(async()=>{await pool.end();process.exit(0);});}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
