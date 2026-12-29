import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, setDoc, addDoc, serverTimestamp, where } from 'firebase/firestore';
import { db } from './firebase';
import { CLASS_OPTIONS, normalizeClassKey } from './classSystem';

const ACTIONS = ['View','Add','Edit','Delete','Approve','Publish','Copy','Print','PDF','Export','Page Setup'];
const MODULE_GROUPS = [
 {group:'Dashboard & Administration',modules:['Dashboard','Schools Management','School Admins','Roles & Permissions','Subscription & Plans','System Settings','School Profile','Profile Update Requests']},
 {group:'Academic Management',modules:['Students','Admission','Teachers & Staff','Teacher Attendance','Classes & Sections','Subjects & Syllabus','Timetable','Attendance','Examinations','Results & Report Cards','Student Performance & Progress','Homework']},
 {group:'Finance Management',modules:['Fee Status','Fee Collection','Fee Structure','Fee Dues','Fee Defaulter Management','Student Ledger','Fee Receipts','Discount & Scholarship','Expenses','Financial Reports','Parent Communication & Call Remarks']},
 {group:'Communication',modules:['Parent Portal','Student Portal','Notices','SMS & Notifications','Online Messages','Homework Updates','Admit Cards']},
 {group:'Other Services',modules:['Certificates','ID Cards','Library','Transport','Inventory','Staff Payroll','Backup & Security','Reports & Analytics']}
];
const PARENT_COMMUNICATION_ACTIONS = ['View','Call','Add','Delete'];
const MODULES = MODULE_GROUPS.flatMap(g=>g.modules.map(name=>({name,actions:name==='Parent Communication & Call Remarks'?PARENT_COMMUNICATION_ACTIONS:ACTIONS})));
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
export default function RolePermissionsModule({schoolId,profile,user,onBack,initialUserId=''}){
 const [data,setData]=useState({roles:{},users:{}}),[people,setPeople]=useState([]),[role,setRole]=useState('parent'),[selectedUserIds,setSelectedUserIds]=useState(()=>{try{return JSON.parse(localStorage.getItem(`smp-permission-users-${schoolId}`)||'[]')}catch{return []}}),[mode,setMode]=useState('role'),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState(''),[audit,setAudit]=useState([]),[search,setSearch]=useState('');
 const selectedUser=selectedUserIds[0]||'';
 useEffect(()=>{try{localStorage.setItem(`smp-permission-users-${schoolId}`,JSON.stringify(selectedUserIds));}catch{}},[schoolId,selectedUserIds]);
 useEffect(()=>{
  let live=true;
  setLoading(true);setMessage('');setData({roles:{},users:{}});setPeople([]);setAudit([]);
  if(!schoolId){setLoading(false);setMessage('School ID is missing. Reopen this panel from your School Admin account.');return()=>{live=false;};}
  (async()=>{
   let loadedPermissionConfig={};
   try{
    const permissionSnap=await getDoc(doc(db,'schoolPermissions',schoolId));
    loadedPermissionConfig=permissionSnap.exists()?permissionSnap.data():{};
    if(live)setData({...{roles:{},users:{}},...loadedPermissionConfig});
   }catch(e){if(live)setMessage('Permission settings could not be read: '+(e.code||e.message||e));}
   try{
    const [u,t]=await Promise.all([
     getDocs(query(collection(db,'users'),where('schoolId','==',schoolId))),
     getDocs(query(collection(db,'teachers'),where('schoolId','==',schoolId)))
    ]);
    if(live){
     const teacherRecords=new Map(t.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
     const teacherAuthById=new Map(t.docs.map(d=>[d.id,d.data().teacherAuthUid||'']));
     const raw=u.docs.map(d=>{const userRecord={id:d.id,...d.data()};const teacherRecord=userRecord.role==='teacher'&&userRecord.teacherId?teacherRecords.get(userRecord.teacherId):null;return teacherRecord?{...userRecord,classes:Array.isArray(teacherRecord.classes)?teacherRecord.classes:(userRecord.classes||[]),assignedClasses:Array.isArray(teacherRecord.classes)?teacherRecord.classes:(userRecord.assignedClasses||[])}:userRecord;}).filter(x=>x.role!=='schooladmin');
     const deduped=[];const seenTeachers=new Set();
     for(const person of raw){if(person.role==='teacher'&&person.teacherId){if(seenTeachers.has(person.teacherId))continue;const authUid=teacherAuthById.get(person.teacherId);if(authUid&&raw.some(x=>x.id===authUid&&x.teacherId===person.teacherId)){if(person.id!==authUid)continue;}else if(raw.some(x=>x.id!==person.id&&x.teacherId===person.teacherId&&!!x.phone)&&!person.phone){continue;}seenTeachers.add(person.teacherId);}deduped.push(person);}
     setPeople(deduped);setSelectedUserIds(prev=>initialUserId&&deduped.some(p=>p.id===initialUserId)?[initialUserId]:prev.filter(id=>deduped.some(p=>p.id===id)));if(initialUserId&&deduped.some(p=>p.id===initialUserId))setMode('user');
     // One-time, non-destructive migration: copy legacy teacher permissions into
     // the central schoolPermissions.users[Auth UID] record. Never delete the old data.
     const legacyConfig=loadedPermissionConfig;
     const migratedUsers={...(legacyConfig.users||{})};let changed=false;
     for(const td of t.docs){const teacher={id:td.id,...td.data()};const uid=teacher.teacherAuthUid;if(!uid)continue;
      const linkedUser=deduped.find(x=>x.id===uid&&x.role==='teacher');if(!linkedUser)continue;
      const oldUserMap=legacyConfig.individualUsers&&typeof legacyConfig.individualUsers==='object'?legacyConfig.individualUsers:{};
      const existing=migratedUsers[uid]||oldUserMap[uid]||oldUserMap[teacher.id]||legacyConfig.users?.[teacher.id]||{};
      const legacy=teacher.permissions&&typeof teacher.permissions==='object'?teacher.permissions:{};
      const converted={...(existing.permissions||{})};
      Object.entries(legacy).forEach(([key,value])=>{if(key==='classAccess')return;const split=key.match(/^(.+):\s*(View|Add|Edit|Delete|Approve|Publish|Copy|Print|PDF|Export|Page Setup)$/);if(split){converted[split[1]]={...(converted[split[1]]||{}),[split[2]]:value===true};}else if(value&&typeof value==='object'&&!Array.isArray(value)){converted[key]={...(converted[key]||{}),...value};}else if(typeof value==='boolean'){converted[key]={...(converted[key]||{}),View:value};}});
      const next={...existing,role:'teacher',teacherId:linkedUser.teacherId||'',authUid:uid,displayName:linkedUser.displayName||linkedUser.name||'',phone:linkedUser.phone||'',permissions:Object.keys(converted).length?converted:(Object.keys(existing.permissions||{}).length?existing.permissions:templates('teacher')),classAccess:Array.isArray(existing.classAccess)?existing.classAccess:(Array.isArray(legacy.classAccess)?legacy.classAccess:(teacher.classes||[]))};
      if(!migratedUsers[uid]||!migratedUsers[uid].permissions||!Array.isArray(migratedUsers[uid].classAccess)){migratedUsers[uid]=next;changed=true;}
     }
     const roleMap={...(legacyConfig.roles||{})};if(!roleMap.teacher){roleMap.teacher=legacyConfig.rolePermissions?.teacher||templates('teacher');changed=true;}
     if(changed){const nextConfig={...legacyConfig,schoolId,users:migratedUsers,roles:roleMap,updatedAt:serverTimestamp(),updatedBy:user?.uid||''};await setDoc(doc(db,'schoolPermissions',schoolId),nextConfig,{merge:true});setData({...{roles:{},users:{}},...nextConfig});} 

    }
   }catch(e){if(live)setMessage(prev=>(prev?prev+' · ':'')+'User list could not be loaded: '+(e.code||e.message||e));}
   try{
    const a=await getDocs(query(collection(db,'permissionAudit'),where('schoolId','==',schoolId)));
    if(live)setAudit(a.docs.map(d=>({id:d.id,...d.data()})).sort((x,y)=>(y.createdAt?.seconds||0)-(x.createdAt?.seconds||0)).slice(0,30));
   }catch(e){if(live)setMessage(prev=>(prev?prev+' · ':'')+'Audit history unavailable: '+(e.code||e.message||e));}
   if(live)setLoading(false);
  })();
  return()=>{live=false;};
 },[schoolId,initialUserId]);
 const current=mode==='role'?(data.roles?.[role]||templates(role)):(data.users?.[selectedUser]?.permissions||templates(people.find(p=>p.id===selectedUser)?.role||'parent'));
 const filteredPeople=useMemo(()=>people.filter(p=>(p.displayName||p.name||p.email||p.phone||'').toLowerCase().includes(search.toLowerCase())),[people,search]);
 const selectedPerson=people.find(p=>p.id===selectedUser);
 const selectedPeople=people.filter(p=>selectedUserIds.includes(p.id));
 const identityFor=(person)=>({role:person?.role||'parent',teacherId:person?.teacherId||'',authUid:person?.id||'',displayName:person?.displayName||person?.name||'',phone:person?.phone||''});
 const updateSelectedUsers=(updater)=>setData(prev=>{const users={...prev.users};selectedPeople.forEach(person=>{users[person.id]=updater(users[person.id]||{},person);});return {...prev,users};});
 const toggleSelectedUser=(id,checked)=>setSelectedUserIds(prev=>checked?[...new Set([...prev,id])]:prev.filter(x=>x!==id));
 const setPermission=(module,action,value)=>{const next={...current,[module]:{...(current[module]||{}),[action]:value}};if(mode==='role')setData(prev=>({...prev,roles:{...prev.roles,[role]:next}}));else updateSelectedUsers((old,person)=>({...old,...identityFor(person),permissions:{...(old.permissions||templates(person.role)),[module]:{...((old.permissions||templates(person.role))[module]||{}),[action]:value}}}));};
 const classAccessFor=(person)=>Array.isArray(data.users?.[person.id]?.classAccess)?data.users[person.id].classAccess:(person.classes||person.assignedClasses||[]);
 const setClassAccessFor=(person,value)=>setData(prev=>({...prev,users:{...prev.users,[person.id]:{...(prev.users?.[person.id]||{}),...identityFor(person),classAccess:value.filter(c=>(person.classes||person.assignedClasses||[]).some(a=>normalizeClassKey(a)===normalizeClassKey(c)))}}}));
 const toggleClassFor=(person,className,checked)=>{const currentAccess=classAccessFor(person);setClassAccessFor(person,checked?[...new Set([...currentAccess.filter(c=>normalizeClassKey(c)!==normalizeClassKey(className)),className])]:currentAccess.filter(c=>normalizeClassKey(c)!==normalizeClassKey(className)));};
 const setVerticalAction=(action,value)=>{const next={...current};MODULES.forEach(m=>{next[m.name]={...(next[m.name]||{}),[action]:value};});if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:next}}));else updateSelectedUsers((old,person)=>{const permissions={...(old.permissions||templates(person.role))};MODULES.forEach(m=>{permissions[m.name]={...(permissions[m.name]||{}),[action]:value};});return {...old,...identityFor(person),permissions};});};
 const applyTemplate=()=>{const t=templates(mode==='role'?role:(selectedPerson?.role||'parent'));if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:t}}));else updateSelectedUsers((old,person)=>({...old,...identityFor(person),permissions:templates(person.role)}));};
 const setAll=(value)=>{const next={};MODULES.forEach(m=>next[m.name]=Object.fromEntries(m.actions.map(a=>[a,value])));if(mode==='role')setData(v=>({...v,roles:{...v.roles,[role]:next}}));else updateSelectedUsers((old,person)=>({...old,...identityFor(person),permissions:next}));};
 const save=async()=>{
  if(profile?.role!=='schooladmin'){setMessage('Only the School Admin can change permissions for this school.');return;}
  if(!schoolId){setMessage('Save failed: School ID is missing. Please reopen this page from your school account.');return;}
  if(mode==='user'&&!selectedUser){setMessage('Please select a user before saving permissions.');return;}
  setSaving(true);setMessage('Saving permissions…');
  try{
   const payload={...data,schoolId,updatedAt:serverTimestamp(),updatedBy:user?.uid||''};
   await setDoc(doc(db,'schoolPermissions',schoolId),payload,{merge:true});
   setMessage('Permissions saved successfully.');
   try{
    await addDoc(collection(db,'permissionAudit'),{schoolId,actorUid:user?.uid||'',actorName:profile?.displayName||profile?.name||'School Admin',target:mode==='role'?`Role: ${ROLE_LABELS[role]}`:`Users: ${selectedPeople.map(p=>p.displayName||p.name||p.phone||p.id).join(', ')}`,change:'Module actions and class access updated',createdAt:serverTimestamp()});
   }catch(auditError){
    console.warn('Permissions saved, but audit history could not be written:',auditError);
    setMessage('Permissions saved successfully. Note: audit history could not be updated.');
   }
  }catch(e){
   console.error('Permission save failed:',e);
   setMessage('Save failed: '+(e.code?e.code+' — ':'')+(e.message||String(e)));
  }finally{setSaving(false);}
 };
 if(profile?.role!=='schooladmin')return <section style={card}>Only the School Admin can manage permissions for this school.</section>;
 if(loading)return <section style={card}>Loading permission settings…</section>;
 return <section style={{display:'grid',gap:14}}>
  <div style={{...card,display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><h2 style={{margin:'0 0 5px'}}>🔐 Advanced Role & Permissions</h2><div style={{fontSize:13,color:'#64748b'}}>Single permission source: all role and individual-user permissions are saved only in schoolPermissions/{schoolId}. Teacher profile records store assigned classes and subjects, not editable permissions.</div></div><button className="secondary" onClick={onBack}>← Back</button></div>
  <div style={{...card,display:'flex',gap:8,flexWrap:'wrap'}}><button className={mode==='role'?'primary':'secondary'} onClick={()=>setMode('role')}>Role Permissions</button><button className={mode==='user'?'primary':'secondary'} onClick={()=>setMode('user')}>Individual Users</button>{mode==='role'&&<select value={role} onChange={e=>setRole(e.target.value)}>{ROLES.map(r=><option value={r} key={r}>{ROLE_LABELS[r]}</option>)}</select>}{mode==='user'&&<><input placeholder="Search user" value={search} onChange={e=>setSearch(e.target.value)} style={{padding:9,border:'1px solid #cbd5e1',borderRadius:8,flex:'1 1 150px'}}/><button className="secondary" onClick={()=>setSelectedUserIds(filteredPeople.map(p=>p.id))}>Select all shown</button><button className="secondary" onClick={()=>setSelectedUserIds([])}>Clear selection</button></>}</div>
  {mode==='user'&&<div style={{...card,display:'grid',gap:8}}><b>Select one or more teachers/users ({selectedUserIds.length} selected)</b>{filteredPeople.map(p=><label key={p.id} style={{display:'flex',alignItems:'center',gap:9,padding:9,border:'1px solid #e2e8f0',borderRadius:9,background:selectedUserIds.includes(p.id)?'#eff6ff':'#fff'}}><input type="checkbox" checked={selectedUserIds.includes(p.id)} onChange={e=>toggleSelectedUser(p.id,e.target.checked)}/><span>{p.displayName||p.name||p.phone||p.id} · {ROLE_LABELS[p.role]||p.role}{p.phone?' · '+p.phone:''}{p.teacherId?' · ID '+p.teacherId:''}</span></label>)}{filteredPeople.length===0&&<small>No matching users found.</small>}</div>}
  {mode==='user'&&!selectedUser?<div style={card}>Select one or more users below. The permission controls will apply to every selected user.</div>:<>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><button className="secondary" onClick={applyTemplate}>Apply Default Template</button><button className="secondary" onClick={()=>setAll(true)}>Allow All</button><button className="secondary" onClick={()=>setAll(false)}>Clear All</button><button className="primary" disabled={saving||!schoolId||(mode==='user'&&!selectedUserIds.length)} onClick={save}>{saving?'Saving…':'Save Permissions'}</button></div>
   {message&&<div role="status" aria-live="polite" style={{...card,marginTop:0,background:message.startsWith('Save failed')?'#fef2f2':message.startsWith('Saving')?'#eff6ff':'#f0fdf4',borderColor:message.startsWith('Save failed')?'#fecaca':message.startsWith('Saving')?'#bfdbfe':'#bbf7d0',color:message.startsWith('Save failed')?'#991b1b':message.startsWith('Saving')?'#1d4ed8':'#166534',fontWeight:600}}>{message}</div>}
   {mode==='user'&&selectedPeople.filter(person=>person.role==='teacher').map(person=>{const assigned=person.classes||person.assignedClasses||[];const access=classAccessFor(person);const accessKeys=access.map(normalizeClassKey);const available=CLASS_OPTIONS.filter(c=>assigned.some(a=>normalizeClassKey(a)===normalizeClassKey(c.value)));return <div key={'class-access-'+person.id} style={{...card,display:'grid',gap:10}}><b>Class Access — {person.displayName||person.name||person.phone||'Teacher'}</b>{available.length===0?<small style={{color:'#b45309'}}>Is teacher ke Teachers & Staff record mein assigned classes nahi mili. Pehle teacher profile mein classes assign karein.</small>:<><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="secondary" onClick={()=>setClassAccessFor(person,available.map(c=>c.value))}>Select All Assigned Classes</button><button className="secondary" onClick={()=>setClassAccessFor(person,[])}>Clear Classes</button></div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(100px,1fr))',gap:8}}>{available.map(c=>{const checked=accessKeys.includes(normalizeClassKey(c.value));return <button key={c.value} type="button" aria-pressed={checked} onClick={()=>toggleClassFor(person,c.value,!checked)} style={{display:'flex',gap:8,alignItems:'center',justifyContent:'flex-start',padding:'11px 10px',border:checked?'1px solid #2563eb':'1px solid #cbd5e1',borderRadius:9,background:checked?'#dbeafe':'#fff',color:checked?'#1d4ed8':'#334155',fontWeight:600,cursor:'pointer',minHeight:44,textAlign:'left'}}><span aria-hidden="true" style={{width:18,height:18,flex:'0 0 18px',borderRadius:4,border:checked?'2px solid #2563eb':'2px solid #94a3b8',background:checked?'#2563eb':'#fff',color:'#fff',display:'grid',placeItems:'center',fontSize:13,lineHeight:1}}>{checked?'✓':''}</span>{c.label}</button>})}</div></>}<small style={{color:'#64748b'}}>Only officially assigned classes can be selected for this teacher.</small></div>;})}
   <div style={{...card,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}><b style={{marginRight:8}}>Vertical action control:</b>{ACTIONS.map(a=><button key={a} className="secondary" onClick={()=>setVerticalAction(a,true)}>Allow {a} in all modules</button>)}<button className="secondary" onClick={()=>ACTIONS.forEach(a=>setVerticalAction(a,false))}>Clear all actions</button></div>
   {mode==='user'&&selectedUserIds.length>1&&<div style={{...card,background:'#eff6ff',borderColor:'#bfdbfe',color:'#1e40af'}}>You selected {selectedUserIds.length} users. The permission preview is based on the first selected user; any permission change and Save Permissions action will apply that change to every selected user individually.</div>}
   <div style={{...card,display:'flex',gap:18,flexWrap:'wrap',alignItems:'center'}}>
    <b>Permission Preview {mode==='user'&&selectedUserIds.length>1?`(applies to ${selectedUserIds.length} selected users)`:''}</b>
    <span>Modules with View access: <b>{MODULES.filter(m=>current?.[m.name]?.View===true).length}</b></span>
    <span>Enabled actions: <b>{MODULES.reduce((n,m)=>n+ACTIONS.filter(a=>current?.[m.name]?.[a]===true).length,0)}</b></span>
   </div>
   {MODULE_GROUPS.map(group=><div key={group.group} style={{display:'grid',gap:10}}><h3 style={{margin:'8px 2px 0'}}>{group.group}</h3>{group.modules.map(name=>{const m=MODULES.find(x=>x.name===name);return <div key={m.name} style={{...card,overflowX:'auto'}}><div style={{fontWeight:800,marginBottom:10}}>{m.name}</div>{m.name==='Parent Communication & Call Remarks'&&<small style={{display:'block',color:'#64748b',marginBottom:10}}>Teacher access is OFF by default. Grant View along with Call and/or Add. Delete is optional. School Admin always has full access.</small>}<div style={{display:'grid',gridTemplateColumns:`repeat(${m.actions.length},minmax(78px,1fr))`,gap:8,minWidth:`${m.actions.length*82}px`}}>{m.actions.map(a=><label key={a} style={{display:'flex',alignItems:'center',justifyContent:'center',gap:5,whiteSpace:'nowrap',background:current?.[m.name]?.[a]?'#ecfdf5':'#f8fafc',borderRadius:8,padding:'8px 5px',fontSize:12}}><input type="checkbox" checked={!!current?.[m.name]?.[a]} onChange={e=>setPermission(m.name,a,e.target.checked)}/>{a}</label>)}</div></div>})}</div>)}
  </>}
  {message&&<div style={{...card,background:message.includes('failed')?'#fef2f2':'#f0fdf4',color:message.includes('failed')?'#991b1b':'#166534'}}>{message}</div>}
  <div style={card}><h3 style={{marginTop:0}}>Recent Permission History</h3>{audit.length?audit.map(a=><div key={a.id} style={{padding:'8px 0',borderTop:'1px solid #e2e8f0',fontSize:13}}><b>{a.actorName||'Admin'}</b> · {a.target} · {a.change}<div style={{color:'#64748b',fontSize:11}}>{a.createdAt?.toDate?.().toLocaleString?.()||'Recently'}</div></div>):<div style={{color:'#64748b',fontSize:13}}>No permission changes recorded yet.</div>}</div>
  <div style={{...card,background:'#fffbeb',borderColor:'#fde68a',fontSize:12,color:'#92400e'}}>Security note: These settings provide permission administration and audit history. Existing Firebase collection rules continue to enforce their current data restrictions. Module-specific action enforcement must be added to each module's Firestore rules before relying on Add/Edit/Delete controls as a complete security boundary.</div>
 </section>;
}
