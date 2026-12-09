import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, query, where, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from './firebase';
import { CLASS_LIST, getClassLabel, getClassOptionsWithLegacy, compareClasses, normalizeClassKey } from './classSystem.js';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
const pct = (p, a) => (p + a) ? Math.round((p / (p + a)) * 100) : 0;
const styles = {
  page:{padding:16,maxWidth:1200,margin:'0 auto',fontFamily:'Arial,sans-serif',color:'#172033'},
  top:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',marginBottom:16},
  card:{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:14,boxShadow:'0 1px 3px rgba(15,23,42,.05)'},
  field:{width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:8,background:'#fff',boxSizing:'border-box'},
  button:{padding:'10px 14px',border:0,borderRadius:8,background:'#2457d6',color:'#fff',fontWeight:700,cursor:'pointer'},
  muted:{color:'#64748b',fontSize:13}
};
export default function AttendanceModule({ schoolId, schoolName, profile, students=[], studentsLoading=false, isTeacher=false, assignedClasses=[], canAddAttendance=false, canEditAttendance=false, onBack }) {
  const [date,setDate]=useState(today());
  const [className,setClassName]=useState('');
  const [records,setRecords]=useState([]);
  const [draft,setDraft]=useState({});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');

  const availableClasses=useMemo(()=>{
    const fromStudents=students.map(s=>s.className).filter(Boolean);
    const assigned=Array.isArray(assignedClasses)&&assignedClasses.length?assignedClasses:(Array.isArray(profile?.classes)?profile.classes:[]);
    // Show assigned classes even while the student query is still loading or returns no rows.
    const values=isTeacher ? assigned : fromStudents;
    const canonical=[...new Set(values.map(normalizeClassKey))];
    return getClassOptionsWithLegacy([...CLASS_LIST,...canonical]).map(x=>x.value).filter(c=>canonical.includes(normalizeClassKey(c))).sort(compareClasses);
  },[students,profile,isTeacher,assignedClasses]);
  useEffect(()=>{
    if(!className && availableClasses.length) setClassName(availableClasses[0]);
    else if(className && !availableClasses.includes(className)) setClassName(availableClasses[0]||'');
  },[availableClasses,className]);

  useEffect(()=>{
    let active=true;
    async function load(){
      setLoading(true);setError('');
      if(!schoolId){setRecords([]);setLoading(false);setError('School select nahi hai.');return;}
      try{
        let docs=[];
        if(isTeacher){
          const classes=Array.isArray(assignedClasses)&&assignedClasses.length?assignedClasses:(Array.isArray(profile?.classes)?profile.classes:[]);
          if(!classes.length) throw new Error('Aapki koi assigned class nahi mili. School Admin se class assignment check karayein.');
          // Firestore Rules are not filters. Query only the exact classes assigned
          // to this teacher; classAliases() adds unassigned legacy labels and makes
          // Firestore reject the entire query as potentially unauthorized.
          const allowedClasses=[...new Set(classes.map(value=>String(value||'').trim()).filter(Boolean))];
          const chunks=[]; for(let i=0;i<allowedClasses.length;i+=30) chunks.push(allowedClasses.slice(i,i+30));
          const snaps=await Promise.all(chunks.map(group=>getDocs(query(collection(db,'attendanceRecords'),where('schoolId','==',schoolId),where('className','in',group)))));
          docs=snaps.flatMap(snap=>snap.docs);
        } else {
          const snap=await getDocs(query(collection(db,'attendanceRecords'),where('schoolId','==',schoolId)));
          docs=snap.docs;
        }
        if(active) setRecords(docs.map(d=>({id:d.id,...d.data()})));
      }catch(e){if(active)setError('Attendance load nahi hui: '+(e?.message||'Unknown error'));}
      finally{if(active)setLoading(false);}
    }
    load();
    return()=>{active=false;};
  },[schoolId,isTeacher,assignedClasses,profile]);

  const classStudents=useMemo(()=>students
    .filter(s=>(s.status||'Active')==='Active'&&!s.passedOut&&normalizeClassKey(s.className)===normalizeClassKey(className))
    .sort((a,b)=>String(a.name||a.studentName||'').localeCompare(String(b.name||b.studentName||''))),[students,className]);
  const dailyRows=useMemo(()=>classStudents.map(s=>{
    const rec=records.find(r=>r.studentId===s.id&&r.date===date);
    return {...s,attendanceStatus:rec?.status||'Not Marked'};
  }),[classStudents,records,date]);
  useEffect(()=>setDraft(Object.fromEntries(dailyRows.map(s=>[s.id,s.attendanceStatus]))),[dailyRows]);

  const summary=useMemo(()=>{
    const rows=records.filter(r=>normalizeClassKey(r.className)===normalizeClassKey(className)&&r.date<=date);
    const byStudent=classStudents.map(s=>{
      const own=rows.filter(r=>r.studentId===s.id);
      const present=own.filter(r=>r.status==='Present').length;
      const absent=own.filter(r=>r.status==='Absent').length;
      const leave=own.filter(r=>r.status==='Leave').length;
      return {id:s.id,name:s.name||s.studentName||'Student',present,absent,leave,percentage:pct(present,absent)};
    });
    const present=byStudent.reduce((n,s)=>n+s.present,0);
    const absent=byStudent.reduce((n,s)=>n+s.absent,0);
    const leave=byStudent.reduce((n,s)=>n+s.leave,0);
    return {byStudent,present,absent,leave,percentage:pct(present,absent)};
  },[records,className,date,classStudents]);

  const save=async()=>{
    if(!schoolId||!className)return;
    setSaving(true);setError('');setMessage('');
    try{
      const writes=classStudents.filter(s=>['Present','Absent','Leave'].includes(draft[s.id])).map(s=>{
        const old=records.find(r=>r.studentId===s.id&&r.date===date);
        // Update the real existing document ID; only new attendance gets a deterministic ID.
        const id=old?.id||`${encodeURIComponent(schoolId)}_${date}_${encodeURIComponent(s.id)}`;
        const isExisting=!!old;
        if(isTeacher && isExisting && !canEditAttendance) throw new Error('Attendance Edit permission required to update an already saved record.');
        if(isTeacher && !isExisting && !canAddAttendance) throw new Error('Attendance Add permission required to save a new record.');
        return setDoc(doc(db,'attendanceRecords',id),{
          schoolId,schoolName:schoolName||'',studentId:s.id,
          studentName:s.name||s.studentName||'',className,section:s.section||'',
          date,status:draft[s.id],markedBy:auth.currentUser?.uid||'',
          markedByRole:profile?.role||'',updatedAt:serverTimestamp(),
          previousStatus:old?.status||'Not Marked'
        },{merge:true});
      });
      if(!writes.length) throw new Error('Kisi student ka Present, Absent ya Leave status select nahi hai.');
      await Promise.all(writes);
      // Reflect committed values immediately; then refresh authoritative records.
      const committedAt=new Date();
      const savedRows=classStudents.filter(s=>['Present','Absent','Leave'].includes(draft[s.id])).map(s=>({
        id:records.find(r=>r.studentId===s.id&&r.date===date)?.id||`${encodeURIComponent(schoolId)}_${date}_${encodeURIComponent(s.id)}`,
        schoolId,schoolName:schoolName||'',studentId:s.id,studentName:s.name||s.studentName||'',
        className,section:s.section||'',date,status:draft[s.id],markedBy:auth.currentUser?.uid||'',
        markedByRole:profile?.role||'',updatedAt:committedAt,previousStatus:records.find(r=>r.studentId===s.id&&r.date===date)?.status||'Not Marked'
      }));
      setRecords(previous=>[...previous.filter(r=>!(r.date===date&&normalizeClassKey(r.className)===normalizeClassKey(className)&&savedRows.some(s=>s.studentId===r.studentId))),...savedRows]);
      // The write has completed successfully at this point. A later refresh
      // can still be denied by read permissions; do not report that as a save failure.
      setMessage('Attendance successfully saved. Present percentage update ho gaya.');
      try {
        let docs=[];
        if(isTeacher){
          const classes=Array.isArray(assignedClasses)&&assignedClasses.length?assignedClasses:(Array.isArray(profile?.classes)?profile.classes:[]);
          // Refresh with the same exact assigned-class constraints used by Rules.
          const allowedClasses=[...new Set(classes.map(value=>String(value||'').trim()).filter(Boolean))];
          const chunks=[]; for(let i=0;i<allowedClasses.length;i+=30) chunks.push(allowedClasses.slice(i,i+30));
          const snaps=await Promise.all(chunks.map(group=>getDocs(query(collection(db,'attendanceRecords'),where('schoolId','==',schoolId),where('className','in',group)))));
          docs=snaps.flatMap(snap=>snap.docs);
        } else { const snap=await getDocs(query(collection(db,'attendanceRecords'),where('schoolId','==',schoolId))); docs=snap.docs; }
        setRecords(docs.map(d=>({id:d.id,...d.data()})));
      } catch(refreshError) {
        const detail=refreshError?.message||'Unknown error';
        setError('Attendance save ho gayi, lekin refresh nahi ho saka: '+detail+' (Rules mein Attendance View permission check karein.)');
      }
    }catch(e){
      const detail=e?.message||'Unknown error';
      setError('Attendance save nahi hui: '+detail);
    }
    finally{setSaving(false);}
  };
  const setAll=status=>setDraft(Object.fromEntries(classStudents.map(s=>[s.id,status])));
  const marked=dailyRows.filter(s=>['Present','Absent','Leave'].includes(draft[s.id])).length;

  return <div style={styles.page}>
    <div style={styles.top}>
      <div><h2 style={{margin:'0 0 5px'}}>Student Attendance</h2><div style={styles.muted}>{schoolName||'School'} · Present/Absent percentage till selected date</div></div>
      {onBack&&<button style={{...styles.button,background:'#e2e8f0',color:'#172033'}} onClick={onBack}>Back</button>}
    </div>
    {error&&<div role="alert" style={{...styles.card,borderColor:'#fecaca',color:'#b91c1c',marginBottom:12}}>{error}</div>}
    {message&&<div role="status" style={{...styles.card,borderColor:'#bbf7d0',color:'#166534',marginBottom:12}}>{message}</div>}
    <div style={{...styles.card,display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12,marginBottom:14}}>
      <label>Class<select style={styles.field} value={className} onChange={e=>setClassName(e.target.value)}>{availableClasses.map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></label>
      <label>Attendance Date<input style={styles.field} type="date" max={today()} value={date} onChange={e=>setDate(e.target.value)}/></label>
      <div style={{alignSelf:'end',...styles.muted}}>Data shown up to {date}</div>
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:10,marginBottom:14}}>
      {[['Present',summary.present,'#166534','#dcfce7'],['Absent',summary.absent,'#991b1b','#fee2e2'],['Leave',summary.leave,'#92400e','#fef3c7'],['Present %',`${summary.percentage}%`,'#1d4ed8','#dbeafe']].map(([label,value,color,bg])=><div key={label} style={{...styles.card,background:bg}}><div style={{fontSize:13,color}}>{label}</div><div style={{fontSize:26,fontWeight:800,color,marginTop:5}}>{value}</div></div>)}
    </div>
    <div style={{...styles.card,marginBottom:14}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap',alignItems:'center'}}><h3 style={{margin:0}}>Mark Daily Attendance</h3><span style={styles.muted}>{marked}/{classStudents.length} marked</span></div>
      <p style={styles.muted}>Present percentage = Present ÷ (Present + Absent) × 100. Leave is excluded.</p>
      <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}>
        <button style={styles.button} onClick={()=>setAll('Present')}>All Present</button>
        <button style={{...styles.button,background:'#fee2e2',color:'#991b1b'}} onClick={()=>setAll('Absent')}>All Absent</button>
        <button style={{...styles.button,background:'#fef3c7',color:'#92400e'}} onClick={()=>setAll('Leave')}>All Leave</button>
      </div>
      {loading||studentsLoading?<p>Loading students and attendance…</p>:!classStudents.length?<p style={styles.muted}>Is class mein active students nahi mile. Teacher ki assigned class aur school selection check karein.</p>:
      <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',minWidth:520}}><thead><tr>{['Student','Status','Previous status'].map(x=><th key={x} style={{textAlign:'left',padding:10,borderBottom:'1px solid #e2e8f0'}}>{x}</th>)}</tr></thead><tbody>{dailyRows.map(s=><tr key={s.id}><td style={{padding:10,borderBottom:'1px solid #f1f5f9'}}>{s.name||s.studentName||'Student'}</td><td style={{padding:10,borderBottom:'1px solid #f1f5f9'}}><select style={styles.field} value={draft[s.id]||'Not Marked'} onChange={e=>setDraft(p=>({...p,[s.id]:e.target.value}))}><option>Not Marked</option><option>Present</option><option>Absent</option><option>Leave</option></select></td><td style={{padding:10,borderBottom:'1px solid #f1f5f9'}}>{records.find(r=>r.studentId===s.id&&r.date===date)?.status||'Not Marked'}</td></tr>)}</tbody></table></div>}
      <div style={{display:'flex',justifyContent:'flex-end',marginTop:14}}><button style={styles.button} disabled={saving||loading||!classStudents.length} onClick={save}>{saving?'Saving…':'Save Attendance'}</button></div>
    </div>
    <div style={styles.card}>
      <h3 style={{marginTop:0}}>Student-wise Attendance Till {date}</h3>
      <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',minWidth:520}}><thead><tr>{['Student','Present','Absent','Leave','Present %'].map(x=><th key={x} style={{textAlign:'left',padding:9,borderBottom:'1px solid #e2e8f0'}}>{x}</th>)}</tr></thead><tbody>{summary.byStudent.map(s=><tr key={s.id}><td style={{padding:9,borderBottom:'1px solid #f1f5f9'}}>{s.name}</td><td style={{padding:9}}>{s.present}</td><td style={{padding:9}}>{s.absent}</td><td style={{padding:9}}>{s.leave}</td><td style={{padding:9,fontWeight:700,color:'#1d4ed8'}}>{s.percentage}%</td></tr>)}</tbody></table></div>
    </div>
  </div>;
}
