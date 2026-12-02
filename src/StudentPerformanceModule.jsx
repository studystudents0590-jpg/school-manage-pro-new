import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { addDoc, collection, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import { CLASS_OPTIONS, getClassLabel, getClassOptionsWithLegacy } from './classSystem';

const panel={background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:16,marginBottom:14};
const field={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',background:'#fff',fontSize:14};
const btn={background:'#2457d6',color:'#fff',border:0,borderRadius:8,padding:'9px 13px',fontWeight:700,cursor:'pointer'};
const soft={background:'#eef2ff',color:'#1e40af',border:0,borderRadius:8,padding:'9px 12px',fontWeight:650,cursor:'pointer'};
const danger={background:'#fee2e2',color:'#b91c1c',border:0,borderRadius:8,padding:'8px 11px',fontWeight:650,cursor:'pointer'};
const errorText=e=>e?.message||e?.code||'Something went wrong.';
const pct=(done,total)=>total?Math.round(done*100/total):0;
const topicMapFor=(entry)=>entry?.topicProgress&&typeof entry.topicProgress==='object'?entry.topicProgress:{};

export default function StudentPerformanceModule({schoolId,schoolName,profile,students=[],isTeacher=false,onBack}){
 const isAdmin=['schooladmin','superadmin'].includes(profile?.role);
 const teacherId=profile?.teacherId||'';
 const [sessions,setSessions]=useState([]),[sessionId,setSessionId]=useState('');
 const [subjects,setSubjects]=useState([]),[plans,setPlans]=useState([]);
 const [className,setClassName]=useState(''),[subjectId,setSubjectId]=useState('');
 const [viewMode,setViewMode]=useState('class');
 const [entries,setEntries]=useState([]),[remarks,setRemarks]=useState([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [selectedStudent,setSelectedStudent]=useState(null),[remarkText,setRemarkText]=useState(''),[editingRemark,setEditingRemark]=useState(null);
 const [paper,setPaper]=useState('A4'),[orientation,setOrientation]=useState('Portrait'),[margin,setMargin]=useState('Normal'),[showHeader,setShowHeader]=useState(true),[showFooter,setShowFooter]=useState(true),[showSignatures,setShowSignatures]=useState(true);
 const [search,setSearch]=useState('');

 useEffect(()=>{
  if(!schoolId){setSessions([]);setLoading(false);return;}
  setLoading(true);setError('');
  const load=async()=>{
   try{
    const snap=await getDocs(query(collection(db,'academicSessions'),where('schoolId','==',schoolId)));
    const rows=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.status==='Active'?-1:1)-(b.status==='Active'?-1:1));
    setSessions(rows);setSessionId(old=>old||rows.find(x=>x.status==='Active')?.id||rows[0]?.id||'');
   }catch(e){setError(`Academic sessions: ${errorText(e)}`);}finally{setLoading(false);}
  };load();
 },[schoolId]);

 useEffect(()=>{
  if(!schoolId||!sessionId){setSubjects([]);setPlans([]);return;}
  let cancelled=false;
  const load=async()=>{
   try{
    const base=[where('schoolId','==',schoolId)];
    if(isTeacher){if(!teacherId){setError('Teacher ID missing in profile.');return;}const allowed=(profile?.classes||[]).filter(Boolean).slice(0,30);if(!allowed.length){setSubjects([]);setPlans([]);return;}base.push(where('teacherIds','array-contains',teacherId),where('className','in',allowed));}
    const s=await getDocs(query(collection(db,'schoolSubjects'),...base));
    const subjectRows=s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.sessionId===sessionId&&(x.status||'Active')!=='Disabled');
    if(cancelled)return;
    setSubjects(subjectRows);
    const planConstraints=[where('schoolId','==',schoolId)];
    if(isTeacher)planConstraints.push(where('teacherIds','array-contains',teacherId),where('className','in',(profile?.classes||[]).filter(Boolean).slice(0,30)));
    const p=await getDocs(query(collection(db,'syllabusPlans'),...planConstraints));
    if(cancelled)return;
    const ids=new Set(subjectRows.map(x=>x.id));
    setPlans(p.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.sessionId===sessionId&&ids.has(x.subjectId)));
    setError('');
   }catch(e){setError(`Subjects / syllabus: ${errorText(e)}`);}
  };load();return()=>{cancelled=true;};
 },[schoolId,sessionId,isTeacher,teacherId]);

 const availableClasses=useMemo(()=>{
  const values=isTeacher?(profile?.classes||[]):[...CLASS_OPTIONS.map(x=>x.value),...subjects.map(x=>x.className)];
  return getClassOptionsWithLegacy(values.filter(Boolean)).map(x=>x.value);
 },[isTeacher,profile?.classes,subjects]);
 useEffect(()=>{if(availableClasses.length)setClassName(old=>availableClasses.includes(old)?old:availableClasses[0]);},[availableClasses]);
 const visibleSubjects=useMemo(()=>subjects.filter(x=>x.className===className),[subjects,className]);
 useEffect(()=>{setSubjectId(old=>visibleSubjects.some(x=>x.id===old)?old:visibleSubjects[0]?.id||'');},[visibleSubjects]);
 const selectedSubject=visibleSubjects.find(x=>x.id===subjectId)||null;
 const selectedPlan=plans.find(x=>x.subjectId===subjectId&&x.className===className&&x.sessionId===sessionId)||null;
 const chapters=selectedPlan?.chapters||[];
 const visibleStudents=useMemo(()=>students.filter(s=>s.schoolId===schoolId&&s.className===className&&(s.status||'Active')==='Active').filter(s=>!isTeacher||(profile?.classes||[]).includes(s.className)).filter(s=>`${s.name||''} ${s.admissionNo||''} ${s.fatherName||''}`.toLowerCase().includes(search.toLowerCase())),[students,schoolId,className,isTeacher,profile?.classes,search]);

 useEffect(()=>{
  if(!schoolId||!sessionId||!className||!subjectId){setEntries([]);setRemarks([]);return;}
  let cancelled=false;
  const load=async()=>{
   try{
    const base=[where('schoolId','==',schoolId),where('sessionId','==',sessionId),where('className','==',className),where('subjectId','==',subjectId)];
    const [e,r]=await Promise.all([
     getDocs(query(collection(db,'studentPerformanceEntries'),...base)),
     getDocs(query(collection(db,'studentPerformanceRemarks'),where('schoolId','==',schoolId),where('className','==',className),where('subjectId','==',subjectId)))
    ]);
    if(cancelled)return;
    setEntries(e.docs.map(d=>({id:d.id,...d.data()})));
    setRemarks(r.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)));
    setError('');
   }catch(e){setError(`Performance data: ${errorText(e)}`);}
  };load();return()=>{cancelled=true;};
 },[schoolId,sessionId,className,subjectId]);

 const entryFor=studentId=>entries.find(x=>x.studentId===studentId);
 const progressFor=studentId=>{
  const map=topicMapFor(entryFor(studentId));let total=0,done=0;
  chapters.forEach(ch=>(ch.topics||[]).forEach(topic=>{total++;if(map[ch.title]?.[topic]===true)done++;}));
  return {total,done,percent:pct(done,total)};
 };
 const saveTopic=async(student,chapterTitle,topic,checked)=>{
  if(!selectedSubject||!schoolId)return;
  setBusy(true);setError('');
  try{
   const old=entryFor(student.id);const topicProgress={...topicMapFor(old),[chapterTitle]:{...(topicMapFor(old)[chapterTitle]||{}),[topic]:checked}};
   const payload={schoolId,sessionId,studentId:student.id,studentName:student.name||'',className,section:student.section||'',subjectId,subjectName:selectedSubject.subjectName||'',topicProgress,updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.uid||'',updatedByName:profile?.displayName||profile?.name||''};
   if(old){await updateDoc(doc(db,'studentPerformanceEntries',old.id),payload);setEntries(rows=>rows.map(x=>x.id===old.id?{...x,...payload}:x));}
   else{const ref=await addDoc(collection(db,'studentPerformanceEntries'),{...payload,createdAt:serverTimestamp()});setEntries(rows=>[...rows,{id:ref.id,...payload}]);}
   setNotice(`${student.name}: progress saved.`);
  }catch(e){setError(`Save progress: ${errorText(e)}`);}finally{setBusy(false);}
 };
 const addRemark=async e=>{
  e.preventDefault();if(!selectedStudent||!remarkText.trim())return;
  setBusy(true);setError('');
  try{
   const payload={schoolId,studentId:selectedStudent.id,studentName:selectedStudent.name||'',className,subjectId,subjectName:selectedSubject?.subjectName||'',text:remarkText.trim(),kind:isTeacher?'teacher':'admin',by:auth.currentUser?.uid||'',byName:profile?.displayName||profile?.name||'Staff',createdAt:serverTimestamp()};
   if(editingRemark&&isAdmin){await updateDoc(doc(db,'studentPerformanceRemarks',editingRemark.id),{text:remarkText.trim(),updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.uid||'',updatedByName:profile?.displayName||profile?.name||''});setRemarks(rows=>rows.map(x=>x.id===editingRemark.id?{...x,text:remarkText.trim()}:x));}
   else{const ref=await addDoc(collection(db,'studentPerformanceRemarks'),payload);setRemarks(rows=>[{id:ref.id,...payload},...rows]);}
   setRemarkText('');setEditingRemark(null);setNotice('Remark saved successfully.');
  }catch(e){setError(`Save remark: ${errorText(e)}`);}finally{setBusy(false);}
 };
 const deleteRemark=async r=>{if(!isAdmin||!window.confirm('Delete this remark?'))return;setBusy(true);try{await deleteDoc(doc(db,'studentPerformanceRemarks',r.id));setRemarks(rows=>rows.filter(x=>x.id!==r.id));setNotice('Remark deleted.');}catch(e){setError(errorText(e));}finally{setBusy(false);}};
 const studentRemarks=id=>remarks.filter(r=>r.studentId===id);
 const reportHtml=(targetStudents)=>{
  const body=targetStudents.map(st=>{
   const ent=entryFor(st.id),map=topicMapFor(ent),pr=progressFor(st.id);
   const topics=chapters.flatMap(ch=>(ch.topics||[]).map(t=>`<tr><td>${escapeHtml(ch.title)}</td><td>${escapeHtml(t)}</td><td>${map[ch.title]?.[t]===true?'Completed':'Pending'}</td></tr>`)).join('');
   const rem=studentRemarks(st.id).map(r=>`<p><b>${escapeHtml(r.byName||r.kind||'')} · ${escapeHtml(r.kind||'')}</b>: ${escapeHtml(r.text)}</p>`).join('')||'<p>No remarks recorded.</p>';
   return `<article class="student"><h2>${escapeHtml(st.name||'Student')}</h2><p>Admission No: ${escapeHtml(st.admissionNo||'—')} · Class: ${escapeHtml(getClassLabel(st.className))} ${escapeHtml(st.section||'')}</p><p><b>Subject:</b> ${escapeHtml(selectedSubject?.subjectName||'')} · <b>Progress:</b> ${pr.percent}% (${pr.done}/${pr.total} topics)</p><table><thead><tr><th>Chapter</th><th>Topic</th><th>Status</th></tr></thead><tbody>${topics||'<tr><td colspan="3">No topics in syllabus.</td></tr>'}</tbody></table><h3>Remarks</h3>${rem}${showSignatures?'<div class="sign"><span>Teacher Signature</span><span>Principal Signature</span><span>Parent Signature</span></div>':''}</article>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Student Performance Report</title><style>@page{size:${paper} ${orientation.toLowerCase()};margin:${margin==='Narrow'?'8mm':margin==='Wide'?'22mm':'14mm'};}body{font-family:Arial,sans-serif;color:#172033;font-size:12px}.school{text-align:center;border-bottom:2px solid #1e40af;padding-bottom:8px;margin-bottom:16px}.school h1{font-size:20px;margin:0 0 4px}.school p{margin:3px}.student{page-break-after:always;break-after:page}.student:last-child{page-break-after:auto}table{border-collapse:collapse;width:100%;margin-top:10px}th,td{border:1px solid #cbd5e1;padding:6px;text-align:left}th{background:#eff6ff}.sign{display:flex;justify-content:space-between;margin-top:50px}.sign span{border-top:1px solid #334155;padding-top:6px;min-width:25%;text-align:center}.footer{margin-top:22px;text-align:center;color:#64748b;font-size:10px}@media screen{body{max-width:900px;margin:20px auto;padding:20px}.student{border:1px solid #ddd;padding:18px;margin-bottom:18px}}</style></head><body>${showHeader?`<header class="school"><h1>${escapeHtml(schoolName||'School')}</h1><p>Student Performance & Progress Report</p><p>${escapeHtml(getClassLabel(className))} · ${escapeHtml(selectedSubject?.subjectName||'')} · ${escapeHtml(sessions.find(x=>x.id===sessionId)?.name||'')}</p></header>`:''}${body}${showFooter?`<div class="footer">Generated by School Manager Pro · ${new Date().toLocaleDateString()}</div>`:''}<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`;
 };
 const printReport=(student=null)=>{const target=student?[student]:visibleStudents;if(!target.length){setError('No students to print.');return;}const w=window.open('','_blank');if(!w){setError('Please allow pop-ups to print the report.');return;}w.document.open();w.document.write(reportHtml(target));w.document.close();};
 const createPdf=targetStudents=>{
  const pdf=new jsPDF({orientation:orientation.toLowerCase(),unit:'mm',format:paper.toLowerCase()});
  const pageW=pdf.internal.pageSize.getWidth(),pageH=pdf.internal.pageSize.getHeight();
  const left=margin==='Narrow'?8:margin==='Wide'?22:14,right=left;let y=14;
  const line=(text,size=10,bold=false)=>{pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);const lines=pdf.splitTextToSize(String(text??''),pageW-left-right);if(y+lines.length*(size*0.42)+3>pageH-14){pdf.addPage();y=14;}pdf.text(lines,left,y);y+=lines.length*(size*0.42)+3;};
  targetStudents.forEach((st,index)=>{
   if(index){pdf.addPage();y=14;}
   if(showHeader){line(schoolName||'School',17,true);line('Student Performance & Progress Report',12,true);line(`${getClassLabel(className)} · ${selectedSubject?.subjectName||''} · ${sessions.find(x=>x.id===sessionId)?.name||''}`,9);pdf.setDrawColor(100);pdf.line(left,y,pageW-right,y);y+=7;}
   const pr=progressFor(st.id),map=topicMapFor(entryFor(st.id));
   line(`Student: ${st.name||''}`,12,true);line(`Admission No: ${st.admissionNo||'—'}    Class: ${getClassLabel(st.className)} ${st.section||''}`,10);line(`Subject: ${selectedSubject?.subjectName||''}    Progress: ${pr.percent}% (${pr.done}/${pr.total} topics)`,10,true);y+=2;
   line('CHAPTER / TOPIC STATUS',10,true);
   chapters.forEach(ch=>(ch.topics||[]).forEach(topic=>line(`${ch.title} — ${topic} : ${map[ch.title]?.[topic]===true?'Completed':'Pending'}`,9)));
   y+=3;line('REMARKS',10,true);
   const rem=studentRemarks(st.id);if(!rem.length)line('No remarks recorded.',9);else rem.forEach(r=>line(`${r.byName||r.kind||'Staff'} (${r.kind||''}): ${r.text}`,9));
   if(showSignatures){y+=15;const width=(pageW-left-right)/3;['Teacher Signature','Principal Signature','Parent Signature'].forEach((label,i)=>{const x=left+i*width;pdf.line(x,y,x+width-6,y);pdf.setFontSize(8);pdf.text(label,x,y+5);});y+=12;}
   if(showFooter){pdf.setFontSize(8);pdf.setTextColor(100);pdf.text(`School Manager Pro · ${new Date().toLocaleDateString()}`,left,pageH-7);pdf.setTextColor(0);}
  });
  return pdf;
 };
 const downloadPdf=student=>{const target=student?[student]:visibleStudents;if(!target.length){setError('No students to export.');return;}try{createPdf(target).save(`${(student?.name||'Class-Performance').replace(/[^a-z0-9-_]/gi,'_')}-${className}-${selectedSubject?.subjectName||'Report'}.pdf`);}catch(e){setError(`PDF: ${errorText(e)}`);}};
 const sharePdf=async student=>{const target=[student];try{const pdf=createPdf(target);const blob=pdf.output('blob');const file=new File([blob],`${(student.name||'Student').replace(/[^a-z0-9-_]/gi,'_')}-Performance.pdf`,{type:'application/pdf'});if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({title:'Student Performance PDF',files:[file]});}else{pdf.save(file.name);setNotice('PDF downloaded. Share it from your device file manager.');}}catch(e){if(e?.name!=='AbortError')setError(`Share PDF: ${errorText(e)}`);}};
 const shareReport=async student=>{const pr=progressFor(student.id);const text=`${schoolName||'School'}\nStudent Performance Report\nStudent: ${student.name}\nClass: ${getClassLabel(className)} ${student.section||''}\nSubject: ${selectedSubject?.subjectName||''}\nProgress: ${pr.percent}% (${pr.done}/${pr.total} topics)\nRemarks:\n${studentRemarks(student.id).map(r=>`- ${r.text}`).join('\n')||'No remarks'}`;try{if(navigator.share)await navigator.share({title:'Student Performance Report',text});else if(navigator.clipboard){await navigator.clipboard.writeText(text);setNotice('Report text copied. You can paste it into WhatsApp.');}}catch(e){if(e?.name!=='AbortError')setError(errorText(e));}};
 const copyReport=async student=>{const pr=progressFor(student.id);const text=`${schoolName||'School'}\n${student.name} · ${getClassLabel(className)} ${student.section||''}\n${selectedSubject?.subjectName||''}: ${pr.percent}% (${pr.done}/${pr.total})\n${studentRemarks(student.id).map(r=>r.text).join('\n')}`;try{await navigator.clipboard.writeText(text);setNotice('Student report copied.');}catch(e){setError('Clipboard access is unavailable in this browser.');}};
 const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const selectedStudentProgress=selectedStudent?progressFor(selectedStudent.id):null;

 if(profile?.role==='superadmin'&&!schoolId)return <section style={panel}>
  <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap',alignItems:'center'}}>
   <div><h2 style={{margin:'0 0 4px'}}>Student Performance & Progress</h2>
    <p style={{margin:0,color:'#64748b'}}>Please select one school from the school selector at the top to view class-wise and subject-wise student performance.</p>
   </div><button style={soft} onClick={onBack}>← Back</button>
  </div>
 </section>;
 if(loading)return <section style={panel}>Loading Student Performance & Progress…</section>;
 return <section>
  <div style={panel}><div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap',alignItems:'center'}}><div><h2 style={{margin:'0 0 4px'}}>Student Performance & Progress</h2><p style={{margin:0,color:'#64748b',fontSize:13}}>Class-wise and subject-wise syllabus topic tracking with student remarks.</p></div><button style={soft} onClick={onBack}>← Back</button></div>
   {error&&<p style={{background:'#fee2e2',color:'#991b1b',padding:10,borderRadius:8}}>{error}</p>}{notice&&<p style={{background:'#dcfce7',color:'#166534',padding:10,borderRadius:8}}>{notice}</p>}
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:10,marginTop:14}}><label>Academic Session<select style={field} value={sessionId} onChange={e=>setSessionId(e.target.value)}>{sessions.map(s=><option key={s.id} value={s.id}>{s.name||s.sessionName||s.id}</option>)}</select></label><label>View<select style={field} value={viewMode} onChange={e=>setViewMode(e.target.value)}><option value="class">Class-wise</option><option value="subject">Subject-wise</option></select></label><label>Class<select style={field} value={className} onChange={e=>setClassName(e.target.value)}>{availableClasses.map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></label><label>Subject<select style={field} value={subjectId} onChange={e=>setSubjectId(e.target.value)}>{visibleSubjects.map(s=><option key={s.id} value={s.id}>{s.subjectName}</option>)}</select></label></div>
  </div>
  <div style={panel}><div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap',alignItems:'center'}}><div><h3 style={{margin:'0 0 4px'}}>{viewMode==='class'?'Class-wise Student List':'Subject-wise Student Progress'}</h3><p style={{margin:0,color:'#64748b',fontSize:13}}>{getClassLabel(className)} · {selectedSubject?.subjectName||'Select a subject'} · {visibleStudents.length} students</p></div><div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button style={soft} onClick={()=>downloadPdf(null)}>Download Class PDF</button><button style={soft} onClick={()=>printReport()}>Print Class</button></div></div>
   <input style={{...field,margin:'12px 0'}} placeholder="Search student name / admission number" value={search} onChange={e=>setSearch(e.target.value)}/>
   {!selectedSubject?<p style={{color:'#b45309'}}>No subject is assigned or available for this class in the selected session.</p>:!chapters.length?<p style={{color:'#b45309'}}>No chapters/topics are linked to this subject yet. Add them in Subjects & Syllabus first.</p>:<div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}><thead><tr>{['Student','Admission No.','Topics Done','Progress','Remarks','Actions'].map(x=><th key={x} style={{padding:9,textAlign:'left',borderBottom:'1px solid #e2e8f0',whiteSpace:'nowrap'}}>{x}</th>)}</tr></thead><tbody>{visibleStudents.map(st=>{const p=progressFor(st.id);return <tr key={st.id}><td style={{padding:9,borderBottom:'1px solid #f1f5f9'}}><b>{st.name}</b><div style={{fontSize:11,color:'#64748b'}}>{st.section||''}</div></td><td style={{padding:9,borderBottom:'1px solid #f1f5f9'}}>{st.admissionNo||'—'}</td><td style={{padding:9,borderBottom:'1px solid #f1f5f9'}}>{p.done}/{p.total}</td><td style={{padding:9,borderBottom:'1px solid #f1f5f9',minWidth:130}}><b>{p.percent}%</b><div style={{height:7,background:'#e2e8f0',borderRadius:9,marginTop:5}}><div style={{width:`${p.percent}%`,height:7,background:'#2563eb',borderRadius:9}}/></div></td><td style={{padding:9,borderBottom:'1px solid #f1f5f9'}}>{studentRemarks(st.id).length}</td><td style={{padding:9,borderBottom:'1px solid #f1f5f9'}}><div style={{display:'flex',gap:5,flexWrap:'wrap'}}><button style={soft} onClick={()=>setSelectedStudent(st)}>View Details</button><button style={soft} onClick={()=>downloadPdf(st)}>Download PDF</button><button style={soft} onClick={()=>sharePdf(st)}>Share PDF</button><button style={soft} onClick={()=>printReport(st)}>Print</button><button style={soft} onClick={()=>copyReport(st)}>Copy</button></div></td></tr>})}{!visibleStudents.length&&<tr><td colSpan="6" style={{padding:18,textAlign:'center',color:'#64748b'}}>No active students found in this class.</td></tr>}</tbody></table></div>}
  </div>
  {selectedStudent&&<div style={{...panel,border:'2px solid #bfdbfe'}}><div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 4px'}}>{selectedStudent.name} · Detailed Progress</h3><p style={{margin:0,color:'#64748b',fontSize:13}}>{getClassLabel(className)} {selectedStudent.section||''} · {selectedSubject?.subjectName||''} · {selectedStudentProgress?.percent||0}%</p></div><button style={soft} onClick={()=>{setSelectedStudent(null);setEditingRemark(null);setRemarkText('');}}>Close</button></div>
   {chapters.map(ch=><div key={ch.title} style={{border:'1px solid #e2e8f0',borderRadius:9,padding:11,marginTop:10}}><b>{ch.title}</b>{(ch.topics||[]).map(topic=>{const checked=topicMapFor(entryFor(selectedStudent.id))[ch.title]?.[topic]===true;return <label key={topic} style={{display:'flex',gap:8,alignItems:'center',padding:'7px 0',borderTop:'1px solid #f1f5f9',fontSize:13}}><input type="checkbox" checked={checked} disabled={busy||(!isAdmin&&!isTeacher)} onChange={e=>saveTopic(selectedStudent,ch.title,topic,e.target.checked)}/><span style={{flex:1}}>{topic}</span><small style={{color:checked?'#15803d':'#b45309'}}>{checked?'Completed':'Pending'}</small></label>})}</div>)}
   <div style={{marginTop:14}}><h4 style={{margin:'0 0 8px'}}>Remarks</h4>{studentRemarks(selectedStudent.id).map(r=><div key={r.id} style={{border:'1px solid #e2e8f0',borderRadius:8,padding:10,marginBottom:7}}><div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><b>{r.byName||r.kind||'Staff'} <small style={{fontWeight:400,color:'#64748b'}}>· {r.kind||''}</small></b>{isAdmin&&<div style={{display:'flex',gap:5}}><button style={soft} onClick={()=>{setEditingRemark(r);setRemarkText(r.text||'');}}>Edit</button><button style={danger} onClick={()=>deleteRemark(r)}>Delete</button></div>}</div><p style={{margin:'6px 0 0',whiteSpace:'pre-wrap'}}>{r.text}</p></div>)}
    <form onSubmit={addRemark} style={{display:'grid',gap:8,marginTop:10}}><textarea style={field} rows="3" value={remarkText} onChange={e=>setRemarkText(e.target.value)} placeholder={editingRemark?'Edit remark':'Add a teacher / admin remark…'} required/><div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button style={btn} disabled={busy||!remarkText.trim()}>{busy?'Saving…':editingRemark?'Update Remark':'Add Remark'}</button>{editingRemark&&<button type="button" style={soft} onClick={()=>{setEditingRemark(null);setRemarkText('');}}>Cancel Edit</button>}</div></form>
   </div>
  </div>}
  <div style={panel}><h3 style={{marginTop:0}}>PDF / Print Page Setup</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:10}}><label>Paper Size<select style={field} value={paper} onChange={e=>setPaper(e.target.value)}><option>A4</option><option>A5</option><option>Letter</option></select></label><label>Orientation<select style={field} value={orientation} onChange={e=>setOrientation(e.target.value)}><option>Portrait</option><option>Landscape</option></select></label><label>Margins<select style={field} value={margin} onChange={e=>setMargin(e.target.value)}><option>Normal</option><option>Narrow</option><option>Wide</option></select></label></div><div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:10}}><label><input type="checkbox" checked={showHeader} onChange={e=>setShowHeader(e.target.checked)}/> School Header</label><label><input type="checkbox" checked={showFooter} onChange={e=>setShowFooter(e.target.checked)}/> Footer / Date</label><label><input type="checkbox" checked={showSignatures} onChange={e=>setShowSignatures(e.target.checked)}/> Signature Lines</label></div><p style={{fontSize:12,color:'#64748b'}}>PDF download aur direct PDF sharing supported devices par available hai. Print button browser print dialog kholta hai.</p></div>
 </section>;
}
