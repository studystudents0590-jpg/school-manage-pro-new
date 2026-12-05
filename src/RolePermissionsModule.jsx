import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, setDoc, addDoc, serverTimestamp, where } from 'firebase/firestore';
import { db } from './firebase';

const MODULES = [
  { name:'Dashboard', actions:['View'] },
  { name:'Students', actions:['View','Add','Edit','Delete','Print','Export'] },
  { name:'Attendance', actions:['View','Add','Edit','Delete','Approve','Export'] },
  { name:'Results & Report Cards', actions:['View','Add','Edit','Delete','Approve','Publish','Print','Export'] },
  { name:'Homework', actions:['View','Add','Edit','Delete','Approve','Publish'] },
  { name:'Timetable', actions:['View','Add','Edit','Delete','Publish','Print'] },
  { name:'Fee Collection', actions:['View','Add','Edit','Delete','Approve','Print','Export'] },
  { name:'Student Ledger', actions:['View','Print','Export'] },
  { name:'Parent Portal', actions:['View'] },
  { name:'Notices', actions:['View','Add','Edit','Delete','Publish'] },
  { name:'Teachers & Staff', actions:['View','Add','Edit','Delete','Approve'] },
  { name:'Classes & Sections', actions:['View','Add','Edit','Delete'] },
  { name:'Subjects & Syllabus', actions:['View','Add','Edit','Delete','Publish'] },
  { name:'Student Performance & Progress', actions:['View','Add','Edit','Export','Print'] },
  { name:'Teacher Attendance', actions:['View','Add','Edit','Approve','Export'] },
  { name:'Examinations', actions:['View','Add','Edit','Delete','Approve','Publish'] },
  { name:'Certificates', actions:['View','Add','Print'] },
  { name:'ID Cards', actions:['View','Add','Print','Export'] },
  { name:'Reports & Analytics', actions:['View','Export','Print'] }
];
const ROLES = ['schooladmin','teacher','parent','student'];
const ROLE_LABELS = {schooladmin:'School Admin',teacher:'Teacher',parent:'Parent',student:'Student'};
const blank = () => Object.fromEntries(MODULES.map(m=>[m.name,Object.fromEntries(m.actions.map(a=>[a,a==='View' && ['Dashboard','Students','Attendance','Results & Report Cards','Homework','Timetable','Parent Portal'].includes(m.name)]))]));
const templates = role => {
 const v=blank();
 if(role==='parent'){['Dashboard','Students','Attendance','Results & Report Cards','Homework','Timetable','Parent Portal','Notices'].forEach(n=>{if(v[n])v[n].View=true;});}
 if(role==='student'){['Dashboard','Attendance','Results & Report Cards','Homework','Timetable','Notices'].forEach(n=>{if(v[n])v[n].View=true;});}
 if(role==='teacher'){MODULES.forEach(m=>{if(v[m.name]){v[m.name].View=true; if(['Attendance','Homework','Results & Report Cards','Student Performance & Progress','Teacher Attendance'].includes(m.name)){['Add','Edit'].forEach(a=>{if(a in v[m.name])v[m.name][a]=true;});}}});}
 return v;
};
const card={border:'1px solid #e2e8f0',borderRadius:12,padding:14,background:'#fff'};
export default function RolePermissionsModule({schoolId,profile,user,onBack}){
 const [data,setData]=useState({roles:{},users:{}}),[people,setPeople]=useState([]),[role,setRole]=useState('parent'),[selectedUser,setSelectedUser]=useState(''),[mode,setMode]=useState('role'),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState(''),[audit,setAudit]=useState([]),[search,setSearch]=useState('');
 useEffect(()=>{let live=true;(async()=>{if(!schoolId){setLoading(false);return;}try{const s=await getDoc(doc(db,'schoolPermissions',schoolId));if(live&&s.exists())setData({...{roles:{},users:{}},...s.data()});const u=await getDocs(query(collection(db,'users'),where('schoolId','==',schoolId)));if(live)setPeople(u.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.role!=='schooladmin'));const a=await getDocs(query(collection(db,'permissionAudit'),where('schoolId','==',schoolId)));if(live)setAudit(a.docs.map(d=>({id:d.id,...d.data()})).sort((x,y)=>(y.createdAt?.seconds||0)-(x.createdAt?.seconds||0)).slice(0,30));}catch(e){if(live)setMessage('Could not load permissions: '+(e.message||e));}finally{if(live)setLoading(false);}})();return()=>{live=false;};},[schoolId]);
 const current=mode==='role'?(data.roles?.[role]||templates(role)):(data.users?.[selectedUser]?.permissions||templates(people.find(p=>p.id===selectedUser)?.role||'parent'));
 const filteredPeople=useMemo(()=>people.filter(p=>(p.displayName||p.name||p.email||p.phone||'').toLowerCase().includes(search.toLowerCase())),[people,search]);
 const setPermission=(module,action,value)=>{const next={...current,[module]:{...(current[module]||{}),[action]:value}};setData(prev=>mode==='role'?({...prev,roles:{...prev.roles,[role]:next}}):({...prev,users:{...prev.users,[selectedUser]:{...(prev.users?.[selectedUser]||{}),permissions:next,role:people.find(p=>p.id===selectedUser)?.role||'parent'}}}));};
 const applyTemplate=()=>{const t=templates(mode==='role'?role:(people.find(p=>p.id===selectedUser)?.role||'parent'));if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:t}}));else setData(v=>({...v,users:{...v.users,[selectedUser]:{...(v.users?.[selectedUser]||{}),role:people.find(p=>p.id===selectedUser)?.role||'parent',permissions:t}}}));};
 const setAll=(value)=>{const next={};MODULES.forEach(m=>next[m.name]=Object.fromEntries(m.actions.map(a=>[a,value])));if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:next}}));else setData(v=>({...v,users:{...v.users,[selectedUser]:{...(v.users?.[selectedUser]||{}),permissions:next}}}));};
 const save=async()=>{if(!schoolId)return;setSaving(true);setMessage('');try{const payload={...data,schoolId,updatedAt:serverTimestamp(),updatedBy:user?.uid||''};await setDoc(doc(db,'schoolPermissions',schoolId),payload,{merge:true});await addDoc(collection(db,'permissionAudit'),{schoolId,actorUid:user?.uid||'',actorName:profile?.displayName||profile?.name||'School Admin',target:mode==='role'?`Role: ${ROLE_LABELS[role]}`:`User: ${selectedUser}`,change:'Permissions updated',createdAt:serverTimestamp()});setMessage('Permissions saved successfully.');}catch(e){setMessage('Save failed: '+(e.message||e));}finally{setSaving(false);}};
 if(loading)return <section style={card}>Loading permission settings…</section>;
 return <section style={{display:'grid',gap:14}}>
  <div style={{...card,display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><h2 style={{margin:'0 0 5px'}}>🔐 Advanced Role & Permissions</h2><div style={{fontSize:13,color:'#64748b'}}>Manage access by role and by individual user. School data remains school-scoped.</div></div><button className="secondary" onClick={onBack}>← Back</button></div>
  <div style={{...card,display:'flex',gap:8,flexWrap:'wrap'}}><button className={mode==='role'?'primary':'secondary'} onClick={()=>setMode('role')}>Role Permissions</button><button className={mode==='user'?'primary':'secondary'} onClick={()=>setMode('user')}>Individual Users</button>{mode==='role'&&<select value={role} onChange={e=>setRole(e.target.value)}>{ROLES.map(r=><option value={r} key={r}>{ROLE_LABELS[r]}</option>)}</select>}{mode==='user'&&<><input placeholder="Search user" value={search} onChange={e=>setSearch(e.target.value)} style={{padding:9,border:'1px solid #cbd5e1',borderRadius:8,flex:'1 1 150px'}}/><select value={selectedUser} onChange={e=>setSelectedUser(e.target.value)}><option value="">Select user…</option>{filteredPeople.map(p=><option key={p.id} value={p.id}>{p.displayName||p.name||p.phone||p.email||p.id} · {ROLE_LABELS[p.role]||p.role}</option>)}</select></>}</div>
  {mode==='user'&&!selectedUser?<div style={card}>Select a user to manage individual permissions. Individual settings override that user's role defaults.</div>:<>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="secondary" onClick={applyTemplate}>Apply Default Template</button><button className="secondary" onClick={()=>setAll(true)}>Allow All</button><button className="secondary" onClick={()=>setAll(false)}>Clear All</button><button className="primary" disabled={saving} onClick={save}>{saving?'Saving…':'Save Permissions'}</button></div>
   {MODULES.map(m=><div key={m.name} style={{...card,overflowX:'auto'}}><div style={{fontWeight:800,marginBottom:10}}>{m.name}</div><div style={{display:'grid',gridTemplateColumns:`repeat(${m.actions.length},minmax(78px,1fr))`,gap:8,minWidth:m.actions.length>5?`${m.actions.length*82}px`:undefined}}>{m.actions.map(a=><label key={a} style={{display:'flex',alignItems:'center',justifyContent:'center',gap:5,whiteSpace:'nowrap',background:'#f8fafc',borderRadius:8,padding:'8px 5px',fontSize:12}}><input type="checkbox" checked={!!current?.[m.name]?.[a]} onChange={e=>setPermission(m.name,a,e.target.checked)}/>{a}</label>)}</div></div>)}
  </>}
  {message&&<div style={{...card,background:message.includes('failed')?'#fef2f2':'#f0fdf4',color:message.includes('failed')?'#991b1b':'#166534'}}>{message}</div>}
  <div style={card}><h3 style={{marginTop:0}}>Recent Permission History</h3>{audit.length?audit.map(a=><div key={a.id} style={{padding:'8px 0',borderTop:'1px solid #e2e8f0',fontSize:13}}><b>{a.actorName||'Admin'}</b> · {a.target} · {a.change}<div style={{color:'#64748b',fontSize:11}}>{a.createdAt?.toDate?.().toLocaleString?.()||'Recently'}</div></div>):<div style={{color:'#64748b',fontSize:13}}>No permission changes recorded yet.</div>}</div>
  <div style={{...card,background:'#fffbeb',borderColor:'#fde68a',fontSize:12,color:'#92400e'}}>Security note: These settings provide permission administration and audit history. Existing Firebase collection rules continue to enforce their current data restrictions. Module-specific action enforcement must be added to each module's Firestore rules before relying on Add/Edit/Delete controls as a complete security boundary.</div>
 </section>;
}
