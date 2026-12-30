'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const file = process.env.DATA_FILE || path.join(__dirname,'rooms.json');
let rooms = {};
if (fs.existsSync(file)) rooms = JSON.parse(fs.readFileSync(file,'utf8'));
function persist() {
  fs.writeFileSync(file + '.tmp',JSON.stringify(rooms));
  fs.renameSync(file + '.tmp',file);
}
function answer(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}
function view(r) { return {room:{code:r.code,title:r.title,members:r.members || []},tasks:r.tasks}; }
function handle(body) {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0,24) : '';
  if (!name) throw new Error('请填写昵称');
  if (body.action === 'create') {
    let code; do { code=crypto.randomBytes(8).toString('hex').toUpperCase(); } while (rooms[code]);
    const r={code,title:name+'的空间',members:[name],tasks:[]}; rooms[code]=r; persist(); return view(r);
  }
  const code=String(body.code || '').toUpperCase();
  if (!/^[A-F0-9]{16}$/.test(code) || !rooms[code]) throw new Error('邀请码无效');
  const r=rooms[code];
  if (!Array.isArray(r.members)) r.members=[...new Set(r.tasks.map(t => t.owner).filter(Boolean))];
  if (!r.members.includes(name)) { r.members.push(name); persist(); }
  if (body.action === 'read') return view(r);
  const t=body.task;
  if (!t || typeof t.id !== 'string' || t.id.length > 100) throw new Error('任务格式错误');
  const index=r.tasks.findIndex(x => x.id === t.id), old=r.tasks[index];
  if (old && t.rev !== old.rev) throw new Error('任务已被其他成员修改，请刷新后重试');
  if (body.action === 'delete') {
    if (!old) throw new Error('任务已不存在');
    r.tasks.splice(index,1);
  } else if (body.action === 'update') {
    if (typeof t.text !== 'string' || !t.text.trim() || t.text.length > 200 ||
        !Number.isFinite(t.due) || !Number.isFinite(new Date(t.due).getTime()) || typeof t.done !== 'boolean')
      throw new Error('任务内容或时间无效');
    if (t.owner && !r.members.includes(t.owner)) throw new Error('负责人不在当前空间');
    const next={id:t.id,text:t.text.trim(),due:t.due,done:t.done,owner:t.owner || (old ? old.owner : name),rev:old ? old.rev+1 : 1};
    if (old) r.tasks[index]=next; else r.tasks.push(next);
  } else throw new Error('未知操作');
  persist(); return view(r);
}
http.createServer((req,res) => {
  if (req.method !== 'POST' || req.url !== '/api') return answer(res,404,{error:'未找到'});
  let data='', size=0;
  req.setEncoding('utf8');
  req.on('data',chunk => { size+=Buffer.byteLength(chunk); if (size > 65536) req.destroy(); else data+=chunk; });
  req.on('end',() => {
    try { answer(res,200,handle(JSON.parse(data))); }
    catch(e) { answer(res,400,{error:e.message || '请求失败'}); }
  });
}).listen(Number(process.env.PORT || 3000),'0.0.0.0',() => console.log('协作服务已启动'));
