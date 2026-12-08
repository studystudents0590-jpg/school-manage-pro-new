import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, setDoc, addDoc, serverTimestamp, where } from 'firebase/firestore';
import { db } from './firebase';
import { CLASS_OPTIONS, normalizeClassKey } from './classSystem';

const ACTIONS = ['View','Add','Edit','Delete','Approve','Publish','Copy','Print','PDF','Export','Page Setup'];
const MODULE_GROUPS = [
 {group:'Dashboard & Administration',modules:['Dashboard','Schools Management','School Admins','Roles & Permissions','Subscription & Plans','System Settings','School Profile','Profile Update Requests']},
 {group:'Academic Management',modules:['Students','Admission','Teachers & Staff','Teacher Attendance','Classes & Sections','Subjects & Syllabus','Timetable','Attendance','Examinations','Results & Report Cards','Student Performance & Progress','Homework']},
 {group:'Finance Management',modules:['Fee Status','Fee Collection','Fee Structure','Fee Dues','Student Ledger','Fee Receipts','Discount & Scholarship','Expenses','Financial Reports']},
 {group:'Communication',modules:['Parent Portal','Student Portal','Notices','SMS & Notifications','Online Messages','Homework Updates','Admit Cards']},
 {group:'Other Services',modules:['Certificates','ID Cards','Library','Transport','Inventory','Staff Payroll','Backup & Security','Reports & Analytics']}
];
const MODULES = MODULE_GROUPS.flatMap(g=>g.modules.map(name=>({name,actions:ACTIONS})));
const ROLES = ['schooladmin','teacher','parent','student'];
const ROLE_LABELS = {schooladmin:'School Admin',teacher:'Teacher',parent:'Parent',student:'Student'};
const blank = () => Object.fromEntries(MODULES.map(m=>[m.name,Object.fromEntries(m.actions.map(a=>[a,false]))]));
const templates = role => {
 const v=blank();
 const defaults = role==='parent' ? ['Dashboard','Students','Attendance','Results & Report Cards','Homework','Timetable','Parent Portal','Notices','Admit Cards'] : role==='student' ? ['Dashboard','Attendance','Results & Report Cards','Homework','Timetable','Notices','Student Portal'] : role==='teacher' ? ['Dashboard','Students','Attendance','Results & Report Cards','Homework','Timetable','Teacher Attendance','Subjects & Syllabus','Student Performance & Progress','Admission'] : [];
 defaults.forEach(n=>{if(v[n])v[n].View=true;});
 if(role==='teacher') ['Attendance','Homework','Results & Report Cards','Teacher Attendance','Student Performance & Progress'].forEach(n=>{if(v[n]){v[n].Add=true;v[n].Edit=true;}});
 return v;
};
const card={border:'1px solid #e2e8f0',borderRadius:12,padding:14,background:'#fff'};
export default function RolePermissionsModule({schoolId,profile,user,onBack}){
 const [data,setData]=useState({roles:{},users:{}}),[people,setPeople]=useState([]),[role,setRole]=useState('parent'),[selectedUser,setSelectedUser]=useState(''),[mode,setMode]=useState('role'),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState(''),[audit,setAudit]=useState([]),[search,setSearch]=useState('');
 useEffect(()=>{let live=true;(async()=>{if(!schoolId){setLoading(false);return;}try{const s=await getDoc(doc(db,'schoolPermissions',schoolId));if(live&&s.exists())setData({...{roles:{},users:{}},...s.data()});const u=await getDocs(query(collection(db,'users'),where('schoolId','==',schoolId)));if(live)setPeople(u.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.role!=='schooladmin'));const a=await getDocs(query(collection(db,'permissionAudit'),where('schoolId','==',schoolId)));if(live)setAudit(a.docs.map(d=>({id:d.id,...d.data()})).sort((x,y)=>(y.createdAt?.seconds||0)-(x.createdAt?.seconds||0)).slice(0,30));}catch(e){if(live)setMessage('Could not load permissions: '+(e.message||e));}finally{if(live)setLoading(false);}})();return()=>{live=false;};},[schoolId]);
 const current=mode==='role'?(data.roles?.[role]||templates(role)):(data.users?.[selectedUser]?.permissions||templates(people.find(p=>p.id===selectedUser)?.role||'parent'));
 const filteredPeople=useMemo(()=>people.filter(p=>(p.displayName||p.name||p.email||p.phone||'').toLowerCase().includes(search.toLowerCase())),[people,search]);
 const selectedPerson=people.find(p=>p.id===selectedUser);
 const selectedUserIdentity=()=>({role:selectedPerson?.role||'parent',teacherId:selectedPerson?.teacherId||'',authUid:selectedPerson?.id||selectedUser,displayName:selectedPerson?.displayName||selectedPerson?.name||'',phone:selectedPerson?.phone||''});
 const setPermission=(module,action,value)=>{const next={...current,[module]:{...(current[module]||{}),[action]:value}};setData(prev=>mode==='role'?({...prev,roles:{...prev.roles,[role]:next}}):({...prev,users:{...prev.users,[selectedUser]:{...(prev.users?.[selectedUser]||{}),...selectedUserIdentity(),permissions:next}}}));};
 const selectedClassAccess=data.users?.[selectedUser]?.classAccess || [];
 const selectedClassKeys=selectedClassAccess.map(normalizeClassKey);
 const setClassAccess=(value)=>setData(prev=>({...prev,users:{...prev.users,[selectedUser]:{...(prev.users?.[selectedUser]||{}),...selectedUserIdentity(),role:selectedPerson?.role||'teacher',classAccess:value}}}));
 const toggleClass=(className,checked)=>setClassAccess(checked?[...new Set([...selectedClassAccess.filter(c=>normalizeClassKey(c)!==normalizeClassKey(className)),className])]:selectedClassAccess.filter(c=>normalizeClassKey(c)!==normalizeClassKey(className)));
 const setVerticalAction=(action,value)=>{const next={...current};MODULES.forEach(m=>{next[m.name]={...(next[m.name]||{}),[action]:value};});if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:next}}));else setData(v=>({...v,users:{...v.users,[selectedUser]:{...(v.users?.[selectedUser]||{}),...selectedUserIdentity(),permissions:next}}}));};
 const applyTemplate=()=>{const t=templates(mode==='role'?role:(people.find(p=>p.id===selectedUser)?.role||'parent'));if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:t}}));else setData(v=>({...v,users:{...v.users,[selectedUser]:{...(v.users?.[selectedUser]||{}),...selectedUserIdentity(),permissions:t}}}));};
 const setAll=(value)=>{const next={};MODULES.forEach(m=>next[m.name]=Object.fromEntries(m.actions.map(a=>[a,value])));if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:next}}));else setData(v=>({...v,users:{...v.users,[selectedUser]:{...(v.users?.[selectedUser]||{}),...selectedUserIdentity(),permissions:next}}}));};
 const save=async()=>{
  if(!schoolId){setMessage('Save failed: School ID is missing. Please reopen this page from your school account.');return;}
  if(mode==='user'&&!selectedUser){setMessage('Please select a user before saving permissions.');return;}
  setSaving(true);setMessage('Saving permissions…');
  try{
   const payload={...data,schoolId,updatedAt:serverTimestamp(),updatedBy:user?.uid||''};
   await setDoc(doc(db,'schoolPermissions',schoolId),payload,{merge:true});
   setMessage('Permissions saved successfully.');
   try{
    await addDoc(collection(db,'permissionAudit'),{schoolId,actorUid:user?.uid||'',actorName:profile?.displayName||profile?.name||'School Admin',target:mode==='role'?`Role: ${ROLE_LABELS[role]}`:`User: ${selectedPerson?.displayName||selectedPerson?.name||selectedUser}`,change:'Module actions and class access updated',createdAt:serverTimestamp()});
   }catch(auditError){
    console.warn('Permissions saved, but audit history could not be written:',auditError);
    setMessage('Permissions saved successfully. Note: audit history could not be updated.');
   }
  }catch(e){
   console.error('Permission save failed:',e);
   setMessage('Save failed: '+(e.code?e.code+' — ':'')+(e.message||String(e)));
  }finally{setSaving(false);}
 };
 if(loading)return <section style={card}>Loading permission settings…</section>;
 return <section style={{display:'grid',gap:14}}>
  <div style={{...card,display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><h2 style={{margin:'0 0 5px'}}>🔐 Advanced Role & Permissions</h2><div style={{fontSize:13,color:'#64748b'}}>Manage access by role and by individual user. School data remains school-scoped.</div></div><button className="secondary" onClick={onBack}>← Back</button></div>
  <div style={{...card,display:'flex',gap:8,flexWrap:'wrap'}}><button className={mode==='role'?'primary':'secondary'} onClick={()=>setMode('role')}>Role Permissions</button><button className={mode==='user'?'primary':'secondary'} onClick={()=>setMode('user')}>Individual Users</button>{mode==='role'&&<select value={role} onChange={e=>setRole(e.target.value)}>{ROLES.map(r=><option value={r} key={r}>{ROLE_LABELS[r]}</option>)}</select>}{mode==='user'&&<><input placeholder="Search user" value={search} onChange={e=>setSearch(e.target.value)} style={{padding:9,border:'1px solid #cbd5e1',borderRadius:8,flex:'1 1 150px'}}/><select value={selectedUser} onChange={e=>setSelectedUser(e.target.value)}><option value="">Select user…</option>{filteredPeople.map(p=><option key={p.id} value={p.id}>{p.displayName||p.name||p.phone||p.email||p.id} · {ROLE_LABELS[p.role]||p.role}{p.phone?' · '+p.phone:''}{p.teacherId?' · ID '+p.teacherId:''}</option>)}</select></>}</div>
  {mode==='user'&&!selectedUser?<div style={card}>Select a user to manage individual permissions. Individual settings override that user's role defaults.</div>:<>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><button className="secondary" onClick={applyTemplate}>Apply Default Template</button><button className="secondary" onClick={()=>setAll(true)}>Allow All</button><button className="secondary" onClick={()=>setAll(false)}>Clear All</button><button className="primary" disabled={saving||!schoolId||(mode==='user'&&!selectedUser)} onClick={save}>{saving?'Saving…':'Save Permissions'}</button></div>
   {message&&<div role="status" aria-live="polite" style={{...card,marginTop:0,background:message.startsWith('Save failed')?'#fef2f2':message.startsWith('Saving')?'#eff6ff':'#f0fdf4',borderColor:message.startsWith('Save failed')?'#fecaca':message.startsWith('Saving')?'#bfdbfe':'#bbf7d0',color:message.startsWith('Save failed')?'#991b1b':message.startsWith('Saving')?'#1d4ed8':'#166534',fontWeight:600}}>{message}</div>}
   {mode==='user'&&selectedPerson?.role==='teacher'&&<div style={{...card,display:'grid',gap:10}}><b>Class Access — one, multiple or all classes</b><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="secondary" onClick={()=>setClassAccess((selectedPerson?.classes||selectedPerson?.assignedClasses||[]).map(c=>CLASS_OPTIONS.find(x=>normalizeClassKey(x.value)===normalizeClassKey(c))?.value).filter(Boolean))}>Select All Assigned Classes</button><button className="secondary" onClick={()=>setClassAccess([])}>Clear Classes</button></div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(100px,1fr))',gap:8}}>{CLASS_OPTIONS.map(c=><label key={c.value} style={{display:'flex',gap:6,alignItems:'center',padding:8,border:'1px solid #e2e8f0',borderRadius:8}}><input type="checkbox" checked={selectedClassKeys.includes(normalizeClassKey(c.value))} onChange={e=>toggleClass(c.value,e.target.checked)}/>{c.label}</label>)}</div><small style={{color:'#64748b'}}>Selected classes are only an additional restriction. They cannot grant access beyond the teacher’s official assigned classes; Firestore Rules must enforce both limits.</small></div>}
   <div style={{...card,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}><b style={{marginRight:8}}>Vertical action control:</b>{ACTIONS.map(a=><button key={a} className="secondary" onClick={()=>setVerticalAction(a,true)}>Allow {a} in all modules</button>)}<button className="secondary" onClick={()=>ACTIONS.forEach(a=>setVerticalAction(a,false))}>Clear all actions</button></div>
   <div style={{...card,display:'flex',gap:18,flexWrap:'wrap',alignItems:'center'}}>
    <b>Permission Preview</b>
    <span>Modules with View access: <b>{MODULES.filter(m=>current?.[m.name]?.View===true).length}</b></span>
    <span>Enabled actions: <b>{MODULES.reduce((n,m)=>n+ACTIONS.filter(a=>current?.[m.name]?.[a]===true).length,0)}</b></span>
   </div>
   {MODULE_GROUPS.map(group=><div key={group.group} style={{display:'grid',gap:10}}><h3 style={{margin:'8px 2px 0'}}>{group.group}</h3>{group.modules.map(name=>{const m=MODULES.find(x=>x.name===name);return <div key={m.name} style={{...card,overflowX:'auto'}}><div style={{fontWeight:800,marginBottom:10}}>{m.name}</div><div style={{display:'grid',gridTemplateColumns:`repeat(${m.actions.length},minmax(78px,1fr))`,gap:8,minWidth:`${m.actions.length*82}px`}}>{m.actions.map(a=><label key={a} style={{display:'flex',alignItems:'center',justifyContent:'center',gap:5,whiteSpace:'nowrap',background:current?.[m.name]?.[a]?'#ecfdf5':'#f8fafc',borderRadius:8,padding:'8px 5px',fontSize:12}}><input type="checkbox" checked={!!current?.[m.name]?.[a]} onChange={e=>setPermission(m.name,a,e.target.checked)}/>{a}</label>)}</div></div>})}</div>)}
  </>}
  {message&&<div style={{...card,background:message.includes('failed')?'#fef2f2':'#f0fdf4',color:message.includes('failed')?'#991b1b':'#166534'}}>{message}</div>}
  <div style={card}><h3 style={{marginTop:0}}>Recent Permission History</h3>{audit.length?audit.map(a=><div key={a.id} style={{padding:'8px 0',borderTop:'1px solid #e2e8f0',fontSize:13}}><b>{a.actorName||'Admin'}</b> · {a.target} · {a.change}<div style={{color:'#64748b',fontSize:11}}>{a.createdAt?.toDate?.().toLocaleString?.()||'Recently'}</div></div>):<div style={{color:'#64748b',fontSize:13}}>No permission changes recorded yet.</div>}</div>
  <div style={{...card,background:'#fffbeb',borderColor:'#fde68a',fontSize:12,color:'#92400e'}}>Security note: These settings provide permission administration and audit history. Existing Firebase collection rules continue to enforce their current data restrictions. Module-specific action enforcement must be added to each module's Firestore rules before relying on Add/Edit/Delete controls as a complete security boundary.</div>
 </section>;
}
