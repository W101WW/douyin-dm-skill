const BASE='http://127.0.0.1:9222';
const url=process.argv[2];
(async()=>{
  const list=await (await fetch(`${BASE}/json/list`)).json();
  let t=list.find(x=>x.type==='page'&&x.url.includes('douyin.com'));
  if(!t){ const r=await fetch(`${BASE}/json/new?${encodeURIComponent(url)}`,{method:'PUT'}); t=await r.json(); }
  else { await fetch(`${BASE}/json/activate/${t.id}`); }
  console.log(JSON.stringify({id:t.id}));
})();
