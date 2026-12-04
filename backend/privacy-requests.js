import crypto from 'node:crypto';
import { pool } from './db.js';

const digest=(value)=>crypto.createHash('sha256').update(Buffer.from(value.replaceAll('-',''),'hex')).digest('hex');
try {
  const [,,action,reference,...rest]=process.argv;
  if(action==='reply'){
    if(!reference)throw new Error('Usage: npm run privacy:requests -- reply REFERENCE');
    const reply=rest.join(' ').trim();if(!reply||reply.length>2000)throw new Error('Reply must contain 1–2000 characters.');
    const result=await pool.query('UPDATE privacy_requests SET reply=$1 WHERE reference_hash=$2',[reply,reference]);
    if(!result.rowCount)throw new Error('Unknown request.');
  }else{
    const {rows}=await pool.query('SELECT reference_hash,topic,message FROM privacy_requests WHERE reply IS NULL ORDER BY created_at');
    for(const row of rows)console.log(row.reference_hash,row.topic,JSON.stringify(row.message));
  }
}catch(error){console.error(error.message);process.exitCode=1;}finally{await pool.end();}
