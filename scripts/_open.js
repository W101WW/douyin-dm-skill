const BASE='http://127.0.0.1:9222';
const url=process.argv[2];
(async()=>{
  const r=await fetch(`${BASE}/json/new?${encodeURIComponent(url)}`,{method:'PUT'});
  const t=await r.json();
  console.log(JSON.stringify({id:t.id,url:t.url}));
})();
