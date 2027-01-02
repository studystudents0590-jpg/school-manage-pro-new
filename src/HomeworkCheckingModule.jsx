import React,{useEffect,useMemo,useState} from 'react';
import {addDoc,collection,doc,onSnapshot,query,serverTimestamp,updateDoc,where} from 'firebase/firestore';
import {db} from './firebase';
import {CLASS_OPTIONS,getClassLabel,normalizeClassKey} from './classSystem';

const field={width:'100%',padding:9,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box'};
const btn={padding:'9px 12px',border:0,borderRadius:8,background:'#2457d6',color:'#fff',fontWeight:700,cursor:'pointer'};
const soft={...btn,background:'#eef2ff',color:'#1e40af'};
const today=()=>new Date().toLocaleDateString('en-CA');
const displayDate=value=>{if(!value)return '';const [y,m,d]=value.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-IN',{day:'2-digit',month:'long',year:'numeric'});};
const defaults={
 individual:{
  Complete:'प्रिय अभिभावक, आपके बच्चे {student_name} ({class}) ने {date} को {subject} का गृहकार्य पूरा कर लिया है। बहुत अच्छा प्रयास! इसी तरह मेहनत जारी रखें। {remarks} धन्यवाद! {school_name}',
  Partial:'प्रिय अभिभावक, आपके बच्चे {student_name} ({class}) ने {date} को {subject} का कुछ गृहकार्य किया है, लेकिन कुछ कार्य अभी अधूरा है। कृपया थोड़ा ध्यान दें और बच्चे को पूरा गृहकार्य करने के लिए प्रेरित करें। {remarks} धन्यवाद! {school_name}',
  'Not Done':'प्रिय अभिभावक, आपके बच्चे {student_name} ({class}) ने {date} को {subject} का गृहकार्य बिल्कुल नहीं किया है। कृपया बच्चे की पढ़ाई पर विशेष ध्यान दें और सुनिश्चित करें कि वह गृहकार्य पूरा करे। {remarks} धन्यवाद! {school_name}'
 },
 all:{
  Complete:'प्रिय अभिभावक, आपके बच्चे {student_name} ({class}) ने {date} को सभी विषयों का गृहकार्य पूरा कर लिया है। बहुत अच्छा प्रयास! इसी तरह मेहनत जारी रखें। {remarks} धन्यवाद! {school_name}',
  Partial:'प्रिय अभिभावक, आपके बच्चे {student_name} ({class}) ने {date} को सभी विषयों के गृहकार्य में से कुछ कार्य पूरा किया है, लेकिन कुछ कार्य अभी अधूरा है। कृपया थोड़ा ध्यान दें और बच्चे को सभी विषयों का गृहकार्य पूरा करने के लिए प्रेरित करें। {remarks} धन्यवाद! {school_name}',
  'Not Done':'प्रिय अभिभावक, आपके बच्चे {student_name} ({class}) ने {date} को किसी भी विषय का गृहकार्य नहीं किया है। कृपया बच्चे की पढ़ाई पर विशेष ध्यान दें और सुनिश्चित करें कि वह सभी विषयों का गृहकार्य नियमित रूप से करे। {remarks} धन्यवाद! {school_name}'
 }
};
const phoneOf=s=>s.parentPhone||s.guardianPhone||s.fatherMobile||s.motherMobile||s.mobile||s.phone||s.contactNumber||'';
export default function HomeworkCheckingModule({schoolId,schoolName,profile,students=[],isTeacher=false,availableSubjects=[]}){
 const [kind,setKind]=useState('Copy'),[className,setClassName]=useState(''),[subject,setSubject]=useState('All Subjects'),[date,setDate]=useState(today()),[mode,setMode]=useState('Individual'),[channel,setChannel]=useState('SMS'),[checkingType,setCheckingType]=useState('Individual Subject');
 const [rows,setRows]=useState([]),[checks,setChecks]=useState({}),[remarks,setRemarks]=useState({}),[templates,setTemplates]=useState(defaults),[showTemplates,setShowTemplates]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 useEffect(()=>{try{const saved=localStorage.getItem(`homework-message-templates-${schoolId}`);if(saved){const parsed=JSON.parse(saved);setTemplates({individual:{...defaults.individual,...(parsed.individual||{})},all:{...defaults.all,...(parsed.all||{})}});}}catch{}},[schoolId]);
 const saveTemplates=()=>{try{localStorage.setItem(`homework-message-templates-${schoolId}`,JSON.stringify(templates));setMsg('Templates saved. They will remain saved until you update them.');}catch{setMsg('Could not save templates on this device.');}};

 const classes=useMemo(()=>CLASS_OPTIONS,[ ]);
 const roster=useMemo(()=>students.filter(s=>normalizeClassKey(s.className)===normalizeClassKey(className)),[students,className]);
 useEffect(()=>{
  if(!schoolId||!className||!date)return;
  const q=query(collection(db,'homeworkChecks'),where('schoolId','==',schoolId),where('className','==',className),where('date','==',date),where('kind','==',kind));
  return onSnapshot(q,snap=>{
   const next={};snap.docs.forEach(d=>{const x={id:d.id,...d.data()};if(x.subject==='__ALL_SUBJECTS__')next[`${x.studentId}__ALL_SUBJECTS`]=x;else if(subject==='All Subjects'||x.subject===subject)next[`${x.studentId}__${x.subject}`]=x;});
   setRows(snap.docs.map(d=>({id:d.id,...d.data()})));setChecks(prev=>({...prev,...Object.fromEntries(Object.entries(next).map(([k,v])=>[k,v.status]))}));
   setRemarks(prev=>({...prev,...Object.fromEntries(Object.entries(next).map(([k,v])=>[k,v.remarks||'']))}));
  },e=>setMsg('Checking records could not load: '+e.message));
 },[schoolId,className,date,kind,subject]);
 const subjects=[...new Set(availableSubjects.filter(x=>normalizeClassKey(x.className)===normalizeClassKey(className)).map(x=>String(x.subjectName||'').trim()).filter(Boolean))];
 const filtered=roster;
 const template=(status,student,sub,remark)=>{
  const raw=templates.individual?.[status]||defaults.individual[status];
  let message=raw.replaceAll('{student_name}',student.name||student.studentName||'Student').replaceAll('{class}',getClassLabel(student.className)).replaceAll('{subject}',sub).replaceAll('{date}',displayDate(date)).replaceAll('{school_name}',schoolName||'School').replaceAll('{remarks}',remark?`शिक्षक की टिप्पणी: ${remark}`:'');
  if(!raw.includes('{date}'))message+=`\nदिनांक: ${displayDate(date)}`;
  return message;
 };

 const allKey=st=>`${st.id}__ALL_SUBJECTS`;
 const allMessage=(status,st,remark)=>{const raw=templates.all?.[status]||defaults.all[status];let message=raw.replaceAll('{student_name}',st.name||st.studentName||'Student').replaceAll('{class}',getClassLabel(st.className)).replaceAll('{overall_status}',status).replaceAll('{remarks}',remark?`शिक्षक की टिप्पणी: ${remark}`:'').replaceAll('{date}',displayDate(date)).replaceAll('{school_name}',schoolName||'School');if(!raw.includes('{date}'))message+=`\nदिनांक: ${displayDate(date)}`;return message;};
 const saveAllSubjects=async()=>{
  if(!className)return setMsg('Please select a class.');
  setBusy(true);setMsg('');
  try{
   for(const st of filtered){
    const key=allKey(st),status=checks[key]; if(!status)continue;
    const old=rows.find(x=>x.studentId===st.id&&x.subject==='__ALL_SUBJECTS__'&&x.kind===kind&&x.date===date);
    const data={schoolId,className,studentId:st.id,studentName:st.name||st.studentName||'',parentUid:st.parentUid||'',parentPhone:phoneOf(st),subject:'__ALL_SUBJECTS__',kind,date,status,remarks:remarks[key]||'',message:allMessage(status,st,remarks[key]),updatedAt:serverTimestamp(),updatedBy:profile?.name||profile?.displayName||''};
    if(old)await updateDoc(doc(db,'homeworkChecks',old.id),data); else await addDoc(collection(db,'homeworkChecks'),{...data,createdAt:serverTimestamp()});
   }
   setMsg('All Subjects checking saved successfully.');
  }catch(e){setMsg('Save failed: '+e.message);}finally{setBusy(false);}
 };
 const launchAllSubjects=st=>{
  const key=allKey(st),status=checks[key]; if(!status)return;
  const phone=phoneOf(st).replace(/[^\d+]/g,''); const body=allMessage(status,st,remarks[key]);
  if(channel==='WhatsApp'){if(!phone){setMsg(`Mobile number missing for ${st.name||st.studentName}.`);return;}window.open(`https://wa.me/${phone}?text=${encodeURIComponent(body)}`,'_blank','noopener,noreferrer');}
  else if(channel==='SMS'){if(!phone){setMsg(`Mobile number missing for ${st.name||st.studentName}.`);return;}window.location.href=`sms:${phone}?body=${encodeURIComponent(body)}`;}
  else setMsg('App notification requires an active Parent App notification service.');
 };
 const save=async()=>{
  if(checkingType==='All Subjects')return saveAllSubjects();
  if(!className)return setMsg('Please select a class.');
  setBusy(true);setMsg('');
  try{
   const selectedSubjects=subject==='All Subjects'?(subjects.length?subjects:['Homework']):[subject];
   for(const st of filtered){
    for(const sub of selectedSubjects){
     const key=`${st.id}__${sub}`,status=checks[key];
     if(!status)continue;
     const old=rows.find(x=>x.studentId===st.id&&x.subject===sub&&x.kind===kind&&x.date===date);
     const data={schoolId,className,studentId:st.id,studentName:st.name||st.studentName||'',parentUid:st.parentUid||'',parentPhone:phoneOf(st),subject:sub,kind,date,status,remarks:remarks[key]||'',message:template(status,st,sub,remarks[key]),updatedAt:serverTimestamp(),updatedBy:profile?.name||profile?.displayName||''};
     if(old)await updateDoc(doc(db,'homeworkChecks',old.id),data);
     else await addDoc(collection(db,'homeworkChecks'),{...data,createdAt:serverTimestamp()});
    }
   }
   setMsg('Homework checking saved successfully.');
  }catch(e){setMsg('Save failed: '+e.message);}finally{setBusy(false);}
 };
 const launch=(st,sub)=>{
  const status=checks[`${st.id}__${sub}`];if(!status)return;
  const body=subject==='All Subjects'
   ? `Dear Parent, homework checking for ${st.name||st.studentName||'your child'} (${getClassLabel(st.className)}) on ${displayDate(date)}:\n`+
     selectedSubjects.filter(name=>checks[`${st.id}__${name}`]).map(name=>`${name}: ${checks[`${st.id}__${name}`]}${remarks[`${st.id}__${name}`]?` (Remarks: ${remarks[`${st.id}__${name}`]})`:''}`).join('\n')+
     `\nThank you, ${schoolName||'School'}.`
   : template(status,st,sub,remarks[`${st.id}__${sub}`]);
  const phone=phoneOf(st).replace(/[^\d+]/g,'');
  if(channel==='WhatsApp'){
   if(!phone){setMsg(`Mobile number missing for ${st.name}.`);return;}
   window.open(`https://wa.me/${phone}?text=${encodeURIComponent(body)}`,'_blank','noopener,noreferrer');
  }else if(channel==='SMS'){
   if(!phone){setMsg(`Mobile number missing for ${st.name}.`);return;}
   window.location.href=`sms:${phone}?body=${encodeURIComponent(body)}`;
  }else setMsg('App notification requires an active Parent App notification service.');
 };
 const selectedSubjects=subject==='All Subjects'?(subjects.length?subjects:['Homework']):[subject];
 return <div style={{...{background:'#fff',border:'1px solid #e2e8f0',borderRadius:13,padding:14,marginTop:12}}}>
  <h3 style={{marginTop:0}}>Homework Checking</h3>
  <label style={{display:'block',fontWeight:700,marginBottom:10}}>Checking Type
   <select style={field} value={checkingType} onChange={e=>setCheckingType(e.target.value)}><option>Individual Subject</option><option>All Subjects</option></select>
  </label>
  {checkingType==='Individual Subject'&&<>
  <div style={{display:'flex' ,gap:8,flexWrap:'wrap',marginBottom:12}}>
   {['Copy','Online'].map(x=><button key={x} style={kind===x?btn:soft} onClick={()=>setKind(x)}>{x} Checking</button>)}
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:9}}>
   <label>Class<select style={field} value={className} onChange={e=>setClassName(e.target.value)}><option value="">Select Class</option>{classes.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
   <label>Subject<select style={field} value={subject} onChange={e=>setSubject(e.target.value)}><option>All Subjects</option>{subjects.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Date<input type="date" style={field} value={date} onChange={e=>setDate(e.target.value)}/></label>
  </div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}>
   <label>Message Method<select style={field} value={channel} onChange={e=>setChannel(e.target.value)}><option>SMS</option><option>WhatsApp</option><option>App</option></select></label>
   <label>Send Mode<select style={field} value={mode} onChange={e=>setMode(e.target.value)}><option>Individual</option><option>Bulk</option></select></label>
   <button style={soft} onClick={()=>setShowTemplates(v=>!v)}>Individual Subject Templates</button>
  </div>
  {showTemplates&&<div style={{background:'#f8fafc',padding:10,borderRadius:9,marginBottom:12}}>
   <b>Individual Subject Templates (editable)</b>
   {Object.keys(defaults.individual).map(k=><label key={k} style={{display:'block',marginTop:8}}>{k}<textarea rows="3" style={field} value={templates.individual[k]} onChange={e=>setTemplates(p=>({...p,individual:{...p.individual,[k]:e.target.value}}))}/></label>)}
   <button style={soft} onClick={saveTemplates}>Save / Update Individual Templates</button>
   <small>Subject name and date are inserted automatically when their placeholders are used. Saved until you update them.</small>
  </div>}
  {!className?<p style={{color:'#64748b'}}>Select a class to view students.</p>:!filtered.length?<p style={{color:'#64748b'}}>No students found in this class.</p>:filtered.map(st=><div key={st.id} style={{borderTop:'1px solid #e2e8f0',padding:'12px 0'}}>
   <b>{st.name||st.studentName}</b><span style={{color:'#64748b',fontSize:12}}> · {getClassLabel(st.className)}</span>
   {selectedSubjects.map(sub=>{const key=`${st.id}__${sub}`,status=checks[key];return <div key={sub} style={{marginTop:8}}>
    <div style={{fontSize:12,color:'#64748b',marginBottom:5}}>{subject==='All Subjects'?sub:''}</div>
    <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
     {['Complete','Partial','Not Done'].map(v=><button key={v} onClick={()=>setChecks(p=>({...p,[key]:v}))} style={{...soft,background:status===v?(v==='Complete'?'#dcfce7':v==='Partial'?'#fef3c7':'#fee2e2'):'#eef2ff',color:status===v?'#111827':'#1e40af',border:status===v?'2px solid #64748b':'1px solid transparent',borderRadius:20,padding:'7px 11px'}}>{status===v?'● ':'○ '}{v}</button>)}
    </div>
    <label style={{display:'block',marginTop:7,fontSize:12}}>Teacher Remarks (Optional)<input style={field} value={remarks[key]||''} onChange={e=>setRemarks(p=>({...p,[key]:e.target.value}))} placeholder="Enter remarks (optional)"/></label>
    <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:7}}>
     <button style={btn} onClick={()=>launch(st,sub)}>{mode==='Individual'?'Send':'Send Individual'}</button>
     <span style={{fontSize:12,color:'#64748b'}}>{rows.find(x=>x.studentId===st.id&&x.subject===sub)?.deliveryStatus==='Sent'?'Sent':'Not Sent'}</span>
    </div>
   </div>;})}
  </div>)}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}>
   <button style={btn} disabled={busy} onClick={save}>{busy?'Saving…':'Save Checking'}</button>
   <button style={soft} onClick={()=>setMsg(channel==='App'?'App bulk notifications are not connected in this project yet.':'True personalized Bulk '+channel+' sending needs an approved SMS/WhatsApp gateway. Individual Send opens the prepared message for the selected parent.')}>Bulk Send</button>
  </div>
  {msg&&<p style={{padding:9,background:'#eff6ff',borderRadius:8,color:'#1e40af'}}>{msg}</p>}
  <p style={{fontSize:12,color:'#64748b'}}>SMS/WhatsApp opens the device's compose screen; the app cannot verify delivery or mark Sent automatically. Bulk mode prepares each selected message but the device may require individual send confirmation. App notification requires Parent App infrastructure.</p>
  </>}
  {checkingType==='All Subjects'&&<div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:9}}>
    <label>Class<select style={field} value={className} onChange={e=>setClassName(e.target.value)}><option value="">Select Class</option>{classes.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
    <label>Date<input type="date" style={field} value={date} onChange={e=>setDate(e.target.value)}/></label>
   </div>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}>
    <label>Message Method<select style={field} value={channel} onChange={e=>setChannel(e.target.value)}><option>SMS</option><option>WhatsApp</option><option>App</option></select></label>
    <label>Send Mode<select style={field} value={mode} onChange={e=>setMode(e.target.value)}><option>Individual</option><option>Bulk</option></select></label>
    <button style={soft} onClick={()=>setShowTemplates(v=>!v)}>All Subjects Message Templates</button>
   </div>
   {showTemplates&&<div style={{background:'#f8fafc',padding:10,borderRadius:9,marginBottom:12}}>
    <b>All Subjects Templates (editable)</b>
    {Object.keys(defaults.all).map(k=><label key={k} style={{display:'block',marginTop:8}}>{k}<textarea rows="3" style={field} value={templates.all[k]} onChange={e=>setTemplates(p=>({...p,all:{...p.all,[k]:e.target.value}}))}/></label>)}
    <button style={soft} onClick={saveTemplates}>Save / Update All Subjects Templates</button>
    <small>One message per student. Date is included automatically if the template omits {'{date}'}. Saved until you update them.</small>
   </div>}
   {!className?<p style={{color:'#64748b'}}>Select a class to view students.</p>:!filtered.length?<p style={{color:'#64748b'}}>No students found in this class.</p>:filtered.map(st=>{
    const key=allKey(st),status=checks[key],saved=rows.find(x=>x.studentId===st.id&&x.subject==='__ALL_SUBJECTS__'&&x.kind===kind&&x.date===date);
    return <div key={st.id} style={{borderTop:'1px solid #e2e8f0',padding:'12px 0'}}>
     <b>{st.name||st.studentName}</b><span style={{color:'#64748b',fontSize:12}}> · {getClassLabel(st.className)}</span>
     <div style={{fontSize:12,color:'#64748b',margin:'8px 0 5px'}}>Overall Homework Status – All Subjects</div>
     <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>{['Complete','Partial','Not Done'].map(v=><button key={v} onClick={()=>setChecks(p=>({...p,[key]:v}))} style={{...soft,background:status===v?(v==='Complete'?'#dcfce7':v==='Partial'?'#fef3c7':'#fee2e2'):'#eef2ff',color:status===v?'#111827':'#1e40af',border:status===v?'2px solid #64748b':'1px solid transparent',borderRadius:20,padding:'7px 11px'}}>{status===v?'● ':'○ '}{v}</button>)}</div>
     <label style={{display:'block',marginTop:7,fontSize:12}}>Teacher Remarks<input style={field} value={remarks[key]||''} onChange={e=>setRemarks(p=>({...p,[key]:e.target.value}))} placeholder="Enter overall remarks"/></label>
     <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:7}}><button style={btn} onClick={()=>launchAllSubjects(st)}>Send Message</button><span style={{fontSize:12,color:'#64748b'}}>{saved?'Saved · ':''}{saved?.deliveryStatus==='Sent'?'Sent':'Not Sent'}</span></div>
    </div>;
   })}
   <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}><button style={btn} disabled={busy} onClick={saveAllSubjects}>{busy?'Saving…':'Save All Subjects Checking'}</button><button style={soft} onClick={()=>setMsg(channel==='App'?'App bulk notifications are not connected in this project yet.':'Bulk sending requires an approved SMS/WhatsApp gateway; each parent message remains separate.')}>Bulk Send</button></div>
   <p style={{fontSize:12,color:'#64748b'}}>All Subjects sends one overall message per student. Subject names and homework names are not included. SMS/WhatsApp opens the device composer; delivery cannot be verified automatically.</p>
  </div>}
 </div>;
}
