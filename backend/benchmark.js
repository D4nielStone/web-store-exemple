import { performance } from 'node:perf_hooks';
import { pool } from './db.js';

const samples=[];
try{
  const paths=[
    ['US','en','featured'],['US','en','title'],['BR','pt-BR','featured'],
    ['BR','en','price'],['US','pt-BR','featured']
  ];
  for(let cycle=0;cycle<11;cycle++){
    for(const [country,language,sort] of paths){
      const start=performance.now();
      await pool.query(`SELECT b.id,b.author,b.genre,t.title,t.description,o.cents,o.stock,m.currency
        FROM offers o JOIN books b ON b.id=o.book_id JOIN book_translations t ON t.book_id=b.id AND t.language=$2
        JOIN markets m ON m.country=o.country WHERE o.country=$1
        ORDER BY ${sort==='price'?'o.cents':sort==='title'?'t.title':'b.display_order'},b.id LIMIT 20`,[country,language]);
      if(cycle) samples.push(performance.now()-start);
    }
  }
  samples.sort((a,b)=>a-b);
  const percentile=(p)=>samples[Math.min(samples.length-1,Math.ceil(samples.length*p)-1)];
  console.log(JSON.stringify({requests:samples.length,medianMs:Number(percentile(.5).toFixed(2)),p95Ms:Number(percentile(.95).toFixed(2)),scope:'PostgreSQL catalog query only; excludes HTTP and rendering'},null,2));
}finally{await pool.end();}
