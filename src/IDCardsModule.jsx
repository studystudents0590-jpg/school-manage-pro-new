import React,{useEffect,useMemo,useState} from 'react';
import {doc,getDoc,setDoc,serverTimestamp,collection,onSnapshot,query,where} from 'firebase/firestore';
import {jsPDF} from 'jspdf';
import {db} from './firebase';

const defaults={templateId:'01',orientation:'vertical',cardSize:'CR80',layout:'frontBack',theme:'#087a3b',accent:'#facc15',textColor:'#17324d',headerHeight:82,headerAlign:'center',logoWidth:42,schoolPhotoWidth:42,showSchoolName:true,showMedium:true,showSchoolAddress:true,showSchoolPhoto:false,showFather:true,showMother:true,showDob:true,showPhone:true,showAddress:false,showAdmission:true,showClass:true,showSection:true,showBlood:false,showQr:false,showBarcode:false,logoPosition:{x:4,y:3},photoPosition:{x:7,y:35},namePosition:{x:38,y:35},detailsPosition:{x:38,y:46},schoolPhotoPosition:{x:72,y:3},photoWidth:58,photoHeight:70,frontFields:['admissionNo','className','fatherName','motherName','dob','phone'],backText:'If found, please return this card to the school office.',academicYear:'2026-27',cardBackground:'',templateName:'Classic Green'};
const cardTemplates=[{id:'01',name:'Classic Green',theme:'#087a3b',accent:'#facc15',textColor:'#17324d',style:'classic'},{id:'02',name:'Lanyard Green',theme:'#087a3b',accent:'#facc15',textColor:'#17324d',style:'lanyard'}];
const fieldLabels={admissionNo:'Admission No.',className:'Class',section:'Section',fatherName:"Father's Name",motherName:"Mother's Name",dob:'Date of Birth',phone:'Contact Number',address:'Address',bloodGroup:'Blood Group'};
const box={background:'#fff',border:'1px solid #dbe3ee',borderRadius:12,padding:14,marginBottom:14};
const inp={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',background:'#fff'};
const pdfImageFormat=(data)=>{const m=String(data||'').match(/^data:image\/(png|jpeg|jpg|webp);/i);if(!m)return undefined;const t=m[1].toLowerCase();return t==='jpg'?'JPEG':t.toUpperCase();};
export default function IDCardsModule({schoolId,schoolName,profile,students=[],studentsLoading=false,onBack}){
 const [branding,setBranding]=useState({}),[settings,setSettings]=useState(defaults),[photoRecords,setPhotoRecords]=useState({}),[allStudentRecords,setAllStudentRecords]=useState(students),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[err,setErr]=useState('');
 const [classFilter,setClassFilter]=useState('All Classes'),[year,setYear]=useState('All Years'),[selected,setSelected]=useState([]),[tab,setTab]=useState('setup'),[previewId,setPreviewId]=useState(''),[studentSearch,setStudentSearch]=useState(''),[setupSide,setSetupSide]=useState('front');
 useEffect(()=>{if(!schoolId){setAllStudentRecords(students||[]);return;}const q=query(collection(db,'students'),where('schoolId','==',schoolId));return onSnapshot(q,snap=>setAllStudentRecords(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setErr(e.message||'Could not load student records for ID Cards.'));},[schoolId]);
 // Student photo documents are keyed by the student document ID. Firestore rules
 // intentionally deny collection listing on studentPhotos, so read each permitted
 // student's own photo document with getDoc instead of querying the collection.
 useEffect(()=>{let live=true;if(!schoolId){setPhotoRecords({});return()=>{live=false;};}
  const loadPhotos=async()=>{const entries=await Promise.all((allStudentRecords||[]).map(async student=>{
   const studentId=student.id||student.studentId;if(!studentId)return null;
   try{const snap=await getDoc(doc(db,'studentPhotos',studentId));if(!snap.exists())return [studentId,''];
    const data=snap.data()||{};if(data.schoolId&&data.schoolId!==schoolId)return [studentId,''];
    return [studentId,data.photoDataUrl||data.photoUrl||data.url||data.photo||''];
   }catch(error){return [studentId,''];}
  }));
  if(live){const map={};entries.filter(Boolean).forEach(([id,url])=>{if(url)map[id]=url;});setPhotoRecords(map);}
  };
  loadPhotos();return()=>{live=false;};
 },[schoolId,allStudentRecords]);
 const studentPhoto=s=>s.studentPhotoUrl||s.photoUrl||s.photo||s.photoDataUrl||photoRecords[s.id]||photoRecords[s.studentId]||'';
 const schoolLogo=branding.logoData||branding.alternativeLogoData||branding.logo||'';
 const schoolBuildingPhoto=branding.buildingData||branding.schoolPhotoData||branding.schoolPhoto||'';
 const awardFor=s=>{const a=s.awards||s.achievements||[];return Array.isArray(a)?a.length>0:!!a;};
 useEffect(()=>{if(!schoolId){setBranding({});setLoading(false);return;}setLoading(true);const brandingRef=doc(db,'schoolSubjects',`school-common-branding-${schoolId}`);const unsub=onSnapshot(brandingRef,snap=>setBranding(snap.exists()?snap.data():{}),e=>setErr(e.message||'Could not sync School Branding.'));let live=true;(async()=>{try{const c=await getDoc(doc(db,'schoolSubjects',`school-id-card-settings-${schoolId}`));if(live&&c.exists()){const saved=c.data()||{};const legacy=!saved.templateId;const chosenTemplate=saved.templateId==='02'&&saved.templateName==='Lanyard Green'?'02':'01';setSettings({...defaults,...saved,templateId:chosenTemplate,templateName:chosenTemplate==='02'?'Lanyard Green':'Classic Green',theme:defaults.theme,accent:defaults.accent,textColor:defaults.textColor,...(legacy?{headerHeight:defaults.headerHeight,logoWidth:defaults.logoWidth,logoPosition:defaults.logoPosition,photoPosition:defaults.photoPosition,namePosition:defaults.namePosition,detailsPosition:defaults.detailsPosition}:{} )});}}catch(e){if(live)setErr(e.message||'Could not load ID Card settings.');}finally{if(live)setLoading(false);}})();return()=>{live=false;unsub();};},[schoolId]);
 const classes=useMemo(()=>[...new Set(allStudentRecords.map(s=>String(s.className||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'})),[allStudentRecords]);
 const eligible=useMemo(()=>allStudentRecords.filter(s=>year==='All Years'||String(s.academicYear||'2026-27')===year).filter(s=>classFilter==='All Classes'||s.className===classFilter),[allStudentRecords,year,classFilter]);
 useEffect(()=>{setSelected(eligible.map(s=>s.id));},[classFilter,year,allStudentRecords]);
 const current=eligible.find(s=>s.id===previewId)||eligible[0]||{};
 const searchedStudents=eligible.filter(s=>String(s.name||'').toLowerCase().includes(studentSearch.toLowerCase())||String(s.admissionNo||'').toLowerCase().includes(studentSearch.toLowerCase()));
  const schoolTitle=branding.schoolName||branding.name||schoolName||'SCHOOL NAME';
  const schoolAddress=[branding.address,branding.city,branding.district,branding.state,branding.pinCode].filter(Boolean).join(', ')||branding.schoolAddress||'';
  const medium=branding.medium||branding.schoolType||branding.schoolMedium||branding.tagline||'ENGLISH MEDIUM';
  const contact=branding.contact||branding.phone||branding.mobile||branding.contactNumber||'';
  const email=branding.email||'',website=branding.website||'';
  const fieldValue=(student,k)=>k==='className'?[student.className,student.section].filter(Boolean).join(' / '):k==='dob'?(student.dob||student.dateOfBirth||student.date_of_birth||''):k==='phone'?(student.phone||student.contactNumber||student.mobile||''):student[k];
  const visibleFields=(student)=>(settings.frontFields||defaults.frontFields).filter(k=>({admissionNo:settings.showAdmission,className:settings.showClass,section:settings.showSection,fatherName:settings.showFather,motherName:settings.showMother,dob:settings.showDob,phone:settings.showPhone,address:settings.showAddress,bloodGroup:settings.showBlood}[k]!==false)&&fieldValue(student,k));
  const cardVisual=(student,side='front')=>{
   const photo=studentPhoto(student),vertical=settings.orientation==='vertical',award=awardFor(student);
   const cw=vertical?210:330,ch=vertical?330:210;
   const headerH=vertical?76:62;
   const card={width:cw,height:ch,border:`3px solid ${settings.theme}`,borderRadius:14,background:settings.cardBackground?`center/cover url(${settings.cardBackground})`:'#fff',overflow:'hidden',color:settings.textColor,boxShadow:'0 3px 12px #00000018',flex:'0 0 auto',position:'relative',boxSizing:'border-box',fontFamily:'Arial,sans-serif'};
   const logo=schoolLogo;
   const fieldValue=k=>k==='className'?[student.className,student.section].filter(Boolean).join(' / '):k==='dob'?(student.dob||student.dateOfBirth||student.date_of_birth||''):k==='phone'?(student.phone||student.contactNumber||student.mobile||''):student[k];
   const fields=(settings.frontFields||defaults.frontFields).filter(k=>({admissionNo:settings.showAdmission,className:settings.showClass,section:settings.showSection,fatherName:settings.showFather,motherName:settings.showMother,dob:settings.showDob,phone:settings.showPhone,address:settings.showAddress,bloodGroup:settings.showBlood}[k]!==false));
   const header=<><div style={{position:'absolute',top:0,left:0,right:0,height:headerH,background:settings.theme,color:'#fff',boxSizing:'border-box',padding:vertical?'10px 8px 5px 58px':'8px 10px 5px 60px',textAlign:'center',borderBottom:`5px solid ${settings.accent||'#facc15'}`}}>
    <div style={{fontWeight:900,fontSize:vertical?14:16,lineHeight:1.15}}>{settings.showSchoolName!==false?schoolTitle:' '}</div>
    {settings.showMedium!==false&&<div style={{display:'inline-block',background:'#ffdf19',color:'#14351f',borderRadius:12,padding:'2px 10px',fontWeight:900,fontSize:8,marginTop:3}}>{medium}</div>}
    {settings.showSchoolAddress!==false&&schoolAddress&&<div style={{fontSize:7.5,lineHeight:1.15,marginTop:3,fontWeight:500}}>{schoolAddress}</div>}
   </div>{schoolLogo&&<img src={schoolLogo} alt="School logo" style={{position:'absolute',left:9,top:9,width:43,height:43,objectFit:'contain',background:'#fff',borderRadius:9,padding:3,boxSizing:'border-box'}}/>}</>;
  if(settings.templateId==='02'){
   const lanyardCard={...card,border:'5px solid #e5e7eb',borderRadius:18,boxShadow:'0 5px 16px #0002',overflow:'visible',marginTop:side==='front'?20:20};
   return <div style={{position:'relative',width:vertical?210:340,height:vertical?330:210,flex:'0 0 auto',paddingTop:18,boxSizing:'border-box'}}>
    <div style={{position:'absolute',top:0,left:'42%',width:'16%',height:26,background:settings.theme,clipPath:'polygon(0 0,100% 0,82% 100%,18% 100%)',borderRadius:'0 0 5px 5px'}}/>
    <div style={lanyardCard}>
     {side==='front'?<>
      <div style={{position:'absolute',inset:'0 0 auto',height:92,background:'linear-gradient(145deg,#111827 0 34%,#08b83c 34% 67%,#ffffff 67% 76%,#08b83c 76%)',color:'#fff',textAlign:'center',padding:'12px 8px',boxSizing:'border-box',fontWeight:800}}>
       <div style={{fontSize:13}}>{schoolTitle}</div><div style={{fontSize:10,fontWeight:500}}>Student ID Card</div>{logo&&<img src={logo} alt="School logo" style={{position:'absolute',left:8,top:7,width:25,height:25,objectFit:'contain',background:'#fff',borderRadius:'50%',padding:2}}/>}
      </div>
      {photo?<img src={photo} alt="Student" style={{position:'absolute',top:72,left:'50%',transform:'translateX(-50%)',width:82,height:82,objectFit:'cover',borderRadius:'50%',border:'4px solid #fff',boxShadow:'0 1px 5px #0005'}}/>:<div style={{position:'absolute',top:72,left:'50%',transform:'translateX(-50%)',width:82,height:82,display:'grid',placeItems:'center',fontSize:10,textAlign:'center',background:'#e5e7eb',borderRadius:'50%',border:'4px solid #fff'}}>Student Photo</div>}
      <b style={{position:'absolute',top:164,left:12,right:12,textAlign:'center',fontSize:14}}>{student.name||'Student Name'}</b>
      <div style={{position:'absolute',top:188,left:14,right:12,fontSize:10,lineHeight:1.55,overflowWrap:'anywhere'}}>{fields.map(k=>{const v=fieldValue(k);return v?<div key={k}><b>{fieldLabels[k]||k}:</b> {v}</div>:null})}</div>
      {branding.principalSignatureData&&<img src={branding.principalSignatureData} alt="Principal signature" style={{position:'absolute',bottom:8,right:10,width:48,height:22,objectFit:'contain'}}/>}
      <div style={{position:'absolute',bottom:0,left:0,right:0,height:7,background:settings.theme}}/>
     </>:<>
      <div style={{position:'absolute',top:0,left:0,right:0,height:90,background:'linear-gradient(145deg,#08b83c 0 45%,#fff 45% 55%,#08b83c 55%)',display:'grid',placeItems:'center'}}>
       {logo?<img src={logo} alt="School logo" style={{width:82,height:72,objectFit:'contain',background:'#fff',borderRadius:'50%',padding:5}}/>:<b style={{fontSize:18,color:'#087a3b'}}>LOGO</b>}
      </div>
      {award?<div style={{position:'absolute',top:112,left:12,right:12,textAlign:'center',fontSize:12,lineHeight:1.7}}><div style={{fontSize:17,fontWeight:900,color:'#a16207'}}>🏆 ACHIEVEMENT CARD</div><b style={{color:settings.theme}}>GOOD STUDENT</b><div>⭐ Keep Learning<br/>⭐ Keep Growing<br/>⭐ Do Your Best</div>{(Array.isArray(student.awards)?student.awards:Array.isArray(student.achievements)?student.achievements:[]).map((a,i)=><div key={i}>{typeof a==='string'?a:(a.title||a.name||a.reason||'Award')}</div>)}</div>:<div style={{position:'absolute',top:105,left:14,right:12,fontSize:10,lineHeight:1.8,overflowWrap:'anywhere'}}>
       {contact&&<div><b>Contact:</b> {contact}</div>}{email&&<div><b>Email:</b> {email}</div>}{website&&<div><b>Website:</b> {website}</div>}{schoolAddress&&<div><b>Address:</b> {schoolAddress}</div>}
       <div style={{marginTop:10,textAlign:'center',fontWeight:800,color:settings.theme}}>IMPORTANT INSTRUCTIONS</div><div style={{marginTop:5}}>{settings.backText||'If found, please return this card to the school office.'}</div>
      </div>}
      {branding.stampData&&<img src={branding.stampData} alt="School stamp" style={{position:'absolute',bottom:9,left:10,width:38,height:38,objectFit:'contain'}}/>}
     </>}
    </div>
   </div>;
  }
   return <div style={card}>
    {header}
    {side==='front'?<>
     <div style={{position:'absolute',top:headerH,left:0,right:0,height:vertical?18:15,background:'#facc15',clipPath:'polygon(0 0,100% 0,100% 45%,50% 100%,0 45%)'}}/>
     <div style={{position:'absolute',top:vertical?headerH+8:headerH+5,left:'18%',right:'18%',height:vertical?22:19,background:'#e11d2e',borderRadius:14,color:'#fff',display:'grid',placeItems:'center',fontSize:vertical?10:11,fontWeight:900,letterSpacing:.2}}>STUDENT ID CARD</div>
     {settings.showSchoolPhoto&&schoolBuildingPhoto&&<img src={schoolBuildingPhoto} alt="School campus" style={{position:'absolute',right:8,top:headerH+24,width:vertical?34:42,height:vertical?34:42,objectFit:'cover',borderRadius:5}}/>}
     {photo?<img src={photo} alt="Student" style={{position:'absolute',left:vertical?13:18,top:vertical?headerH+53:headerH+38,width:vertical?61:66,height:vertical?78:83,objectFit:'cover',borderRadius:8,border:`2px solid ${settings.theme}`,background:'#fff'}}/>:<div style={{position:'absolute',left:vertical?13:18,top:vertical?headerH+53:headerH+38,width:vertical?61:66,height:vertical?78:83,border:`2px dashed ${settings.theme}`,borderRadius:8,display:'grid',placeItems:'center',fontSize:8,textAlign:'center',background:'#f8fafc'}}>Student Photo</div>}
     <div style={{position:'absolute',left:vertical?84:96,right:10,top:vertical?headerH+51:headerH+38,fontSize:vertical?10:11,lineHeight:1.45,overflowWrap:'anywhere'}}>
      <b style={{display:'block',fontSize:vertical?12:13,marginBottom:4,color:'#142f24'}}>{student.name||'Student Name'}</b>
      {fields.map(k=><div key={k}><b>{fieldLabels[k]||k}:</b> {fieldValue(student,k)}</div>)}
     </div>
     <div style={{position:'absolute',left:vertical?14:18,right:vertical?14:18,bottom:vertical?77:52,height:vertical?25:22,display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
      {settings.showBarcode!==false&&<div aria-label="Student barcode" style={{height:vertical?22:20,flex:1,maxWidth:'68%',background:'repeating-linear-gradient(90deg,#111 0 1px,#fff 1px 2px,#111 2px 4px,#fff 4px 5px,#111 5px 6px,#fff 6px 8px)',border:'1px solid #ddd'}}/>}
      {settings.showQr&&<div style={{width:vertical?30:26,height:vertical?30:26,border:'2px solid #111',background:'repeating-conic-gradient(#111 0% 25%,#fff 0% 50%) 0 / 7px 7px',position:'relative'}}><div style={{position:'absolute',inset:3,border:'3px solid #111',background:'#fff'}}/></div>}
     </div>
     <div style={{position:'absolute',left:10,right:10,bottom:vertical?31:20,height:vertical?37:25,display:'flex',alignItems:'center',justifyContent:'space-between'}}>
      <div style={{width:'28%',textAlign:'center',fontSize:7,fontWeight:700}}>{branding.managerSignatureData&&<img src={branding.managerSignatureData} alt="Manager signature" style={{display:'block',width:'100%',height:22,objectFit:'contain'}}/>}<span>Manager</span></div>
      <div style={{width:'34%',height:vertical?37:28,display:'grid',placeItems:'center'}}>{branding.stampData&&<img src={branding.stampData} alt="School stamp" style={{width:vertical?35:27,height:vertical?35:27,objectFit:'contain'}}/>}</div>
      <div style={{width:'28%',textAlign:'center',fontSize:7,fontWeight:700}}>{branding.principalSignatureData&&<img src={branding.principalSignatureData} alt="Principal signature" style={{display:'block',width:'100%',height:22,objectFit:'contain'}}/>}<span>Principal</span></div>
     </div>
     <div style={{position:'absolute',bottom:0,left:0,right:0,height:vertical?19:15,background:settings.theme,color:'#fff',display:'grid',placeItems:'center',fontSize:9,fontWeight:800}}>Session : {settings.academicYear||'2026-27'}</div>
    </>:award?<div style={{position:'absolute',top:headerH+25,left:12,right:12,bottom:10,textAlign:'center',fontSize:12,lineHeight:1.6}}><div style={{fontSize:18,fontWeight:900,color:'#a16207'}}>🏆 ACHIEVEMENT CARD</div><b style={{color:settings.theme,fontSize:15}}>GOOD STUDENT</b><div style={{marginTop:10}}>⭐ Keep Learning<br/>⭐ Keep Growing<br/>⭐ Do Your Best</div>{(Array.isArray(student.awards)?student.awards:Array.isArray(student.achievements)?student.achievements:[]).map((a,i)=><div key={i}>{typeof a==='string'?a:(a.title||a.name||a.reason||'Award')}</div>)}</div>:<>
     <div style={{position:'absolute',top:headerH+24,left:10,right:10,textAlign:'center',fontSize:11,fontWeight:900,color:settings.theme}}>SCHOOL INFORMATION</div>
     <div style={{position:'absolute',top:headerH+44,left:15,right:15,fontSize:vertical?9:10,lineHeight:1.45,color:settings.textColor}}>
      <div style={{marginBottom:7}}>If found, please return this card to the school office.</div>
      {schoolAddress&&<div style={{marginBottom:5}}><b>Address:</b> {schoolAddress}</div>}
      {contact&&<div style={{marginBottom:4}}><b>Contact:</b> {contact}</div>}
      {email&&<div style={{marginBottom:4}}><b>Email:</b> {email}</div>}
      {website&&<div style={{marginBottom:7}}><b>Website:</b> {website}</div>}
      <b style={{display:'block',color:settings.theme,textAlign:'center',marginTop:8}}>IMPORTANT INSTRUCTIONS</b>
      <div style={{marginTop:4}}>{settings.backText||'Carry this card while in school. If found, return it to the school office.'}</div>
     </div>
     <div style={{position:'absolute',bottom:vertical?12:8,left:10,right:10,height:vertical?32:24,display:'flex',alignItems:'center',justifyContent:'space-between'}}>{branding.stampData&&<img src={branding.stampData} alt="School stamp" style={{width:vertical?30:24,height:vertical?30:24,objectFit:'contain'}}/>}<div style={{flex:1,textAlign:'right',fontSize:7,fontWeight:700}}>{branding.principalSignatureData&&<img src={branding.principalSignatureData} alt="Principal signature" style={{display:'block',marginLeft:'auto',width:55,height:22,objectFit:'contain'}}/>}Principal</div></div>
     <div style={{position:'absolute',bottom:0,left:0,right:0,height:4,background:settings.theme}}/>
    </>}
   </div>;
  };
 const set=(k,v)=>setSettings(p=>({...p,[k]:v}));
 const dragStart=(key,e)=>{e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture?.(e.pointerId);set('activeDrag',key);};
 const dragMove=(key,e)=>{if(settings.activeDrag!==key)return;const rect=e.currentTarget.getBoundingClientRect();const x=Math.max(0,Math.min(88,((e.clientX-rect.left)/rect.width)*100));const y=Math.max(0,Math.min(88,((e.clientY-rect.top)/rect.height)*100));set(key+'Position',{x,y});};
 const dragEnd=()=>set('activeDrag','');
 const pos=(key,def)=>{const v=settings[key+'Position'];return v&&typeof v==='object'&&Number.isFinite(Number(v.x))&&Number.isFinite(Number(v.y))?v:def;};

 const save=async()=>{if(!schoolId)return setErr('Select one school first.');if(profile?.role==='teacher'||profile?.role==='parent')return setErr('Only authorized School Admin can save ID Card settings.');setBusy(true);setErr('');setMsg('');try{await setDoc(doc(db,'schoolSubjects',`school-id-card-settings-${schoolId}`),{...settings,schoolId,applyToAllStudents:true,applyToAllClasses:true,designScope:'all-students-all-classes',updatedAt:serverTimestamp(),updatedBy:profile?.uid||profile?.email||''},{merge:true});setMsg('ID Card setup saved for this school.');}catch(e){setErr(e.message||'Could not save ID Card settings.');}finally{setBusy(false)}};
 const uploadBackground=async file=>{if(!file)return;if(file.size>5*1024*1024)return setErr('Background image must be under 5 MB.');const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file)});set('cardBackground',data)};
 const toggleField=(key)=>set('frontFields',settings.frontFields.includes(key)?settings.frontFields.filter(x=>x!==key):[...settings.frontFields,key]);
 const cardSize=settings.cardSize==='CR80'?(settings.orientation==='vertical'?[54,85.6]:[85.6,54]):settings.cardSize==='A6'?(settings.orientation==='vertical'?[105,148]:[148,105]):(settings.orientation==='vertical'?[55,90]:[90,55]);
 const drawCard=(pdf,s,side='front')=>{const [w,h]=cardSize;const x=5,y=5;
 if(settings.templateId==='02'){
  pdf.setDrawColor(8,122,59);pdf.setLineWidth(1);pdf.roundedRect(x,y,w,h,3,3);pdf.setFillColor(8,122,59);pdf.roundedRect(x+0.5,y+0.5,w-1,Math.min(23,h*.28),2,2,'F');pdf.setTextColor(255,255,255);pdf.setFont('helvetica','bold');pdf.setFontSize(8);pdf.text(String(branding.schoolName||schoolName||'SCHOOL').slice(0,38),x+w/2,y+8,{align:'center',maxWidth:w-10});pdf.setFont('helvetica','normal');pdf.setFontSize(6);pdf.text('Student ID Card',x+w/2,y+13,{align:'center'});
  if(schoolLogo){try{pdf.addImage(schoolLogo,pdfImageFormat(schoolLogo),x+3,y+2,8,8,undefined,'FAST')}catch{}}
  if(side==='front'){
   const photo=studentPhoto(s);if(photo){try{pdf.addImage(photo,pdfImageFormat(photo),x+w/2-10,y+18,20,22,undefined,'FAST')}catch{}}
   pdf.setTextColor(20,35,45);pdf.setFont('helvetica','bold');pdf.setFontSize(8);pdf.text(String(s.name||'Student Name').slice(0,35),x+w/2,y+44,{align:'center',maxWidth:w-8});pdf.setFont('helvetica','normal');pdf.setFontSize(6);
   const pdfFields=(settings.frontFields||defaults.frontFields).filter(k=>({admissionNo:settings.showAdmission,className:settings.showClass,section:settings.showSection,fatherName:settings.showFather,motherName:settings.showMother,dob:settings.showDob,phone:settings.showPhone,address:settings.showAddress,bloodGroup:settings.showBlood}[k]!==false));let line=0;pdfFields.forEach(k=>{let val=k==='className'?[s.className,s.section].filter(Boolean).join(' / '):k==='dob'?(s.dob||s.dateOfBirth||s.date_of_birth||''):k==='phone'?(s.phone||s.contactNumber||s.mobile||''):s[k];if(val){pdf.text(`${fieldLabels[k]||k}: ${String(val)}`.slice(0,52),x+5,y+51+line*4,{maxWidth:w-10});line++;}});
   if(branding.principalSignatureData){try{pdf.addImage(branding.principalSignatureData,'PNG',x+w-22,y+h-10,16,5)}catch{}}
  }else if(awardFor(s)){
   pdf.setTextColor(153,93,0);pdf.setFont('helvetica','bold');pdf.setFontSize(10);pdf.text('ACHIEVEMENT CARD',x+w/2,y+31,{align:'center'});pdf.setFontSize(8);pdf.text('GOOD STUDENT',x+w/2,y+39,{align:'center'});pdf.setFontSize(7);pdf.text('Keep Learning  ·  Keep Growing',x+w/2,y+47,{align:'center'});pdf.text('Do Your Best',x+w/2,y+54,{align:'center'});
  }else{
   pdf.setTextColor(8,122,59);pdf.setFont('helvetica','bold');pdf.setFontSize(8);pdf.text('SCHOOL INFORMATION',x+w/2,y+29,{align:'center'});pdf.setTextColor(30,41,59);pdf.setFont('helvetica','normal');pdf.setFontSize(6);let yy=y+36;[branding.contact?`Contact: ${branding.contact}`:'',branding.email?`Email: ${branding.email}`:'',branding.website?`Website: ${branding.website}`:'',branding.address?`Address: ${branding.address}`:'',settings.backText||'If found, please return this card to the school office.'].filter(Boolean).forEach(line=>{pdf.text(String(line).slice(0,75),x+4,yy,{maxWidth:w-8});yy+=5});
  }
  if(branding.stampData){try{pdf.addImage(branding.stampData,'PNG',x+4,y+h-13,9,9)}catch{}}return;
 }
  const hexRgb=hex=>{const v=String(hex||'#087a3b').replace('#','');return [parseInt(v.slice(0,2),16)||8,parseInt(v.slice(2,4),16)||122,parseInt(v.slice(4,6),16)||59];};
  const green=hexRgb(settings.theme),yellow=hexRgb(settings.accent||'#facc15'),ink=hexRgb(settings.textColor||'#17324d');
  pdf.setDrawColor(...green);pdf.setLineWidth(.9);pdf.roundedRect(x,y,w,h,2.2,2.2);
  if(settings.cardBackground){try{pdf.addImage(settings.cardBackground,pdfImageFormat(settings.cardBackground),x+.5,y+.5,w-1,h-1,undefined,'FAST')}catch{}}
  const vertical=h>=w,headH=vertical?20:15,scale=Math.min(w/54,h/85.6);
  pdf.setFillColor(...green);pdf.roundedRect(x+.5,y+.5,w-1,headH+1,2,2,'F');
  pdf.setFillColor(...yellow);pdf.rect(x+.5,y+headH-1,w-1,1.4,'F');
  if(schoolLogo){try{pdf.addImage(schoolLogo,pdfImageFormat(schoolLogo),x+2.2,y+2,8,8,undefined,'FAST')}catch{}}
  pdf.setTextColor(255,255,255);pdf.setFont('helvetica','bold');pdf.setFontSize(vertical?8:9);
  pdf.text(String(branding.schoolName||branding.name||schoolName||'SCHOOL NAME').slice(0,42),x+w/2+3,y+5.2,{align:'center',maxWidth:w-14});
  pdf.setFillColor(255,223,25);pdf.roundedRect(x+w*.32,y+6.5,w*.36,3,1.2,1.2,'F');
  pdf.setTextColor(20,45,28);pdf.setFontSize(4.5);pdf.text(String(branding.medium||branding.schoolType||branding.schoolMedium||'ENGLISH MEDIUM').slice(0,30),x+w/2,y+8.7,{align:'center',maxWidth:w*.34});
  pdf.setTextColor(255,255,255);pdf.setFont('helvetica','normal');pdf.setFontSize(4);
  const addr=[branding.address,branding.city,branding.district,branding.state,branding.pinCode].filter(Boolean).join(', ')||branding.schoolAddress||'';
  if(addr)pdf.text(addr.slice(0,85),x+w/2,y+11.5,{align:'center',maxWidth:w-13});
  if(side==='front'){
   const badgeY=y+headH+3;pdf.setFillColor(225,29,46);pdf.roundedRect(x+w*.18,badgeY,w*.64,4.3,2,2,'F');pdf.setTextColor(255,255,255);pdf.setFont('helvetica','bold');pdf.setFontSize(5.5);pdf.text('STUDENT ID CARD',x+w/2,badgeY+2.9,{align:'center'});
   const photo=studentPhoto(s),photoX=x+3.2,photoY=badgeY+7.5,photoW=vertical?15:18,photoH=vertical?20:22;
   if(photo){try{pdf.addImage(photo,pdfImageFormat(photo),photoX,photoY,photoW,photoH,undefined,'FAST')}catch{}}
   else{pdf.setDrawColor(...green);pdf.roundedRect(photoX,photoY,photoW,photoH,1,1);pdf.setFontSize(4);pdf.setTextColor(100,116,139);pdf.text('PHOTO',photoX+photoW/2,photoY+photoH/2,{align:'center'});}
   const fields=(settings.frontFields||defaults.frontFields).filter(k=>({admissionNo:settings.showAdmission,className:settings.showClass,section:settings.showSection,fatherName:settings.showFather,motherName:settings.showMother,dob:settings.showDob,phone:settings.showPhone,address:settings.showAddress,bloodGroup:settings.showBlood}[k]!==false));
   const tx=photoX+photoW+2.5,tw=w-(tx-x)-2.5;pdf.setTextColor(...ink);pdf.setFont('helvetica','bold');pdf.setFontSize(vertical?6.3:7);pdf.text(String(s.name||'Student Name').slice(0,34),tx,photoY+2,{maxWidth:tw});
   pdf.setFont('helvetica','normal');pdf.setFontSize(vertical?4.7:5.2);
   let yy=photoY+5.5;fields.forEach(k=>{const v=fieldValue(s,k);if(v&&yy<y+h-22){const label=fieldLabels[k]||k;const line=`${label}: ${String(v)}`;pdf.text(line.slice(0,90),tx,yy,{maxWidth:tw});yy+=3.35;}});
   // Barcode band, signatures and school stamp occupy a fixed footer zone.
   const barY=y+h-19,barX=x+4,barW=w*.58,barH=4.2;let bx=barX;const code=String(s.admissionNo||s.id||'IPS');
   for(let i=0;i<Math.min(70,code.length*5+18)&&bx<barX+barW;i++){const wide=((code.charCodeAt(i%code.length)+i*7)%4===0)?0.48:0.22;pdf.setFillColor(20,20,20);pdf.rect(bx,barY,wide,barH,'F');bx+=wide+.22;}
   if(settings.showQr){pdf.setDrawColor(20,20,20);pdf.rect(x+w-11,barY-1,7,7);pdf.setFontSize(3);pdf.text('ID',x+w-7.5,barY+3.5,{align:'center'});}
   const sigY=y+h-11.2;
   if(branding.managerSignatureData){try{pdf.addImage(branding.managerSignatureData,pdfImageFormat(branding.managerSignatureData),x+3,sigY-3,11,4,undefined,'FAST')}catch{}}
   if(branding.stampData){try{pdf.addImage(branding.stampData,pdfImageFormat(branding.stampData),x+w/2-4,sigY-5,8,8,undefined,'FAST')}catch{}}
   if(branding.principalSignatureData){try{pdf.addImage(branding.principalSignatureData,pdfImageFormat(branding.principalSignatureData),x+w-14,sigY-3,11,4,undefined,'FAST')}catch{}}
   pdf.setTextColor(...ink);pdf.setFont('helvetica','bold');pdf.setFontSize(3.8);pdf.text('Manager',x+8.5,y+h-5.5,{align:'center'});pdf.text('Principal',x+w-8.5,y+h-5.5,{align:'center'});
   pdf.setFillColor(...green);pdf.rect(x+.7,y+h-3.7,w-1.4,3,'F');pdf.setTextColor(255,255,255);pdf.setFontSize(4.5);pdf.text(`Session : ${settings.academicYear||'2026-27'}`,x+w/2,y+h-1.6,{align:'center'});
  }else if(awardFor(s)){
   pdf.setTextColor(153,93,0);pdf.setFont('helvetica','bold');pdf.setFontSize(10);pdf.text('ACHIEVEMENT CARD',x+w/2,y+headH+12,{align:'center'});pdf.setFontSize(9);pdf.text('GOOD STUDENT',x+w/2,y+headH+19,{align:'center'});pdf.setFontSize(6.5);pdf.setTextColor(35,85,55);pdf.text('Keep Learning  ·  Keep Growing',x+w/2,y+headH+26,{align:'center'});pdf.text('Do Your Best',x+w/2,y+headH+31,{align:'center'});
   const awards=Array.isArray(s.awards)?s.awards:Array.isArray(s.achievements)?s.achievements:[];pdf.setFontSize(5.5);awards.slice(0,4).forEach((a,i)=>pdf.text(String(typeof a==='string'?a:(a.title||a.name||a.reason||'Award')).slice(0,48),x+4,y+headH+38+i*4,{maxWidth:w-8}));
  }else{
   pdf.setTextColor(...green);pdf.setFont('helvetica','bold');pdf.setFontSize(7);pdf.text('SCHOOL INFORMATION',x+w/2,y+headH+8,{align:'center'});
   pdf.setTextColor(...ink);pdf.setFont('helvetica','normal');pdf.setFontSize(5.5);let yy=y+headH+14;
   const backLines=[settings.backText||'If found, please return this card to the school office.',addr,contact?`Contact: ${contact}`:'',email?`Email: ${email}`:'',website?`Website: ${website}`:''];
   backLines.filter(Boolean).forEach(line=>{const parts=pdf.splitTextToSize(String(line),w-9);pdf.text(parts.slice(0,2),x+4.5,yy);yy+=Math.min(parts.length,2)*3.3+1.3;});
   pdf.setTextColor(...green);pdf.setFont('helvetica','bold');pdf.setFontSize(6);pdf.text('IMPORTANT INSTRUCTIONS',x+w/2,Math.min(yy+2,y+h-17),{align:'center'});
   pdf.setTextColor(...ink);pdf.setFont('helvetica','normal');pdf.setFontSize(4.8);pdf.text('Carry this card while in school. Show it on demand. If found, return it to the school office.',x+4.5,Math.min(yy+6,y+h-12),{maxWidth:w-9});
   if(branding.stampData){try{pdf.addImage(branding.stampData,pdfImageFormat(branding.stampData),x+4,y+h-10,7,7,undefined,'FAST')}catch{}}
   if(branding.principalSignatureData){try{pdf.addImage(branding.principalSignatureData,pdfImageFormat(branding.principalSignatureData),x+w-17,y+h-9,12,4,undefined,'FAST')}catch{}}
  }

 };
 const exportPdf=async(share=false,scope='selected')=>{const chosen=scope==='school'?allStudentRecords:scope==='class'?eligible:eligible.filter(s=>selected.includes(s.id));if(!chosen.length)return setErr('Select at least one student.');setBusy(true);setErr('');try{const [w,h]=cardSize;const pdf=new jsPDF({orientation:w>h?'landscape':'portrait',unit:'mm',format:[w+10,h+10]});chosen.forEach((s,i)=>{if(i)pdf.addPage();drawCard(pdf,s,'front');if(settings.layout==='frontBack'){pdf.addPage();drawCard(pdf,s,'back')}});const filename=`ID-Cards-${year}-${classFilter.replace(/\s/g,'-')}.pdf`;if(share&&navigator.share&&navigator.canShare){const file=new File([pdf.output('blob')],filename,{type:'application/pdf'});if(navigator.canShare({files:[file]})){await navigator.share({title:'Student ID Cards',files:[file]});setMsg('PDF share sheet opened.');}else{pdf.save(filename);setMsg(`${chosen.length} student ID card(s) exported to PDF.`)}}else{pdf.save(filename);setMsg(`${chosen.length} student ID card(s) exported to PDF.`)}}catch(e){if(e?.name!=='AbortError')setErr(e.message||'PDF export failed.')}finally{setBusy(false)}};
 if(loading)return <section className="workspace"><p>Loading ID Cards…</p></section>;
 const previewStyle={width:settings.orientation==='vertical'?190:300,height:settings.orientation==='vertical'?300:190,border:`2px solid ${settings.theme}`,borderRadius:12,background:settings.cardBackground?`center/cover url(${settings.cardBackground})`:'#fff',overflow:'hidden',position:'relative',padding:10,boxSizing:'border-box',color:settings.textColor};
 return <section className="workspace"><div className="module-navigation"><button className="back" onClick={onBack}>← Back</button><button className="back dashboard-direct" onClick={onBack}>⌂ Dashboard</button></div><div className="section-head"><div><h2>🪪 ID Cards</h2><p>School details from Common School Branding · Student records from Students</p></div><span style={{background:'#dcfce7',color:'#166534',padding:'8px 12px',borderRadius:20,fontWeight:800}}>✓ School Branding: Auto Apply</span></div>
 {err&&<p style={{background:'#fee2e2',color:'#991b1b',padding:10,borderRadius:8}}>{err}</p>}{msg&&<p style={{background:'#dcfce7',color:'#166534',padding:10,borderRadius:8}}>{msg}</p>}
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}>{[['setup','Card Setup'],['students','Select Students'],['individual','Individual Cards'],['all','All Students View'],['preview','Live Preview'],['print','Download & Print']].map(([k,t])=><button key={k} onClick={()=>setTab(k)} style={{border:0,borderRadius:8,padding:'10px 14px',background:tab===k?'#1d4ed8':'#eff6ff',color:tab===k?'#fff':'#1e40af',fontWeight:700}}>{t}</button>)}</div>
 {tab==='setup'&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))',gap:12,alignItems:'stretch'}}>
  <div style={{...box,margin:0,background:'#f8fbff'}}>
   <h3 style={{marginTop:0}}>① Card Settings</h3>
   <label style={{display:'block',fontWeight:700,marginBottom:8}}>Card Orientation<select style={inp} value={settings.orientation} onChange={e=>set('orientation',e.target.value)}><option value="vertical">Vertical (Portrait)</option><option value="horizontal">Horizontal (Landscape)</option></select></label>
   <label style={{display:'block',fontWeight:700,marginBottom:8}}>Card Sides<select style={inp} value={settings.layout} onChange={e=>set('layout',e.target.value)}><option value="frontBack">Front + Back</option><option value="front">Front Only</option></select></label>
   <label style={{display:'block',fontWeight:700,marginBottom:12}}>Card Size<select style={inp} value={settings.cardSize} onChange={e=>set('cardSize',e.target.value)}><option value="CR80">PVC CR80 (85.6 × 54 mm)</option><option value="A6">A6</option><option value="custom">Custom preview size</option></select></label>
   <details open><summary style={{padding:'10px 0',fontWeight:800,cursor:'pointer'}}>Photo Size & Position</summary><label>Photo width<input style={inp} type="range" min="35" max="90" value={settings.photoWidth||58} onChange={e=>set('photoWidth',Number(e.target.value))}/></label><label>Photo height<input style={inp} type="range" min="35" max="120" value={settings.photoHeight||70} onChange={e=>set('photoHeight',Number(e.target.value))}/></label></details>
   <details><summary style={{padding:'10px 0',fontWeight:800,cursor:'pointer'}}>Logo & School Header</summary><label>Logo size<input style={inp} type="range" min="25" max="60" value={settings.logoWidth||42} onChange={e=>set('logoWidth',Number(e.target.value))}/></label><label>Header height<input style={inp} type="range" min="60" max="100" value={settings.headerHeight||82} onChange={e=>set('headerHeight',Number(e.target.value))}/></label><label>Header alignment<select style={inp} value={settings.headerAlign||'center'} onChange={e=>set('headerAlign',e.target.value)}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><label><input type="checkbox" checked={settings.showSchoolName!==false} onChange={e=>set('showSchoolName',e.target.checked)}/> Show school name</label><label><input type="checkbox" checked={settings.showMedium!==false} onChange={e=>set('showMedium',e.target.checked)}/> Show medium</label><label><input type="checkbox" checked={settings.showSchoolAddress!==false} onChange={e=>set('showSchoolAddress',e.target.checked)}/> Show address</label><label><input type="checkbox" checked={!!settings.showSchoolPhoto} onChange={e=>set('showSchoolPhoto',e.target.checked)}/> Show school photo</label></details>
   <details><summary style={{padding:'10px 0',fontWeight:800,cursor:'pointer'}}>Student Details & Fields</summary><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:5}}>{[['showAdmission','Admission No.'],['showClass','Class'],['showSection','Section'],['showFather',"Father's Name"],['showMother',"Mother's Name"],['showDob','Date of Birth'],['showPhone','Contact Number'],['showAddress','Address'],['showBlood','Blood Group'],['showQr','QR label'],['showBarcode','Barcode']].map(([k,t])=><label key={k}><input type="checkbox" checked={!!settings[k]} onChange={e=>set(k,e.target.checked)}/> {t}</label>)}</div><p style={{fontSize:12,color:'#64748b'}}>Student name, photo and details are read from the Students module.</p></details>
   <details><summary style={{padding:'10px 0',fontWeight:800,cursor:'pointer'}}>Back Side Content</summary><textarea style={{...inp,minHeight:75}} value={settings.backText} onChange={e=>set('backText',e.target.value)}/></details>
   <details><summary style={{padding:'10px 0',fontWeight:800,cursor:'pointer'}}>Signatures & Stamp</summary><p style={{fontSize:12,color:'#64748b'}}>Principal/Manager signatures and school stamp automatically load from School Branding.</p><p style={{fontSize:12}}>{branding.managerSignatureData?'✓ Manager signature loaded':'Manager signature not uploaded'} · {branding.principalSignatureData?'✓ Principal signature loaded':'Principal signature not uploaded'} · {branding.stampData?'✓ School stamp loaded':'School stamp not uploaded'}</p></details>
   <details><summary style={{padding:'10px 0',fontWeight:800,cursor:'pointer'}}>Colours, Font & Style</summary><label>Card theme colour<input style={inp} type="color" value={settings.theme} onChange={e=>set('theme',e.target.value)}/></label><label>Accent colour<input style={inp} type="color" value={settings.accent} onChange={e=>set('accent',e.target.value)}/></label><label>Text colour<input style={inp} type="color" value={settings.textColor} onChange={e=>set('textColor',e.target.value)}/></label><label>Card background<input style={inp} type="file" accept="image/*" onChange={e=>uploadBackground(e.target.files?.[0])}/></label></details>
  </div>
  <div style={{...box,margin:0,background:'#f8fbff'}}>
   <h3 style={{marginTop:0}}>② Choose Card Design (2 Designs)</h3>
   <p style={{fontSize:12,color:'#64748b'}}>Design 01 is automatic by default. Choose Design 02 only when you want the lanyard style.</p>
   {cardTemplates.map(t=><button key={t.id} onClick={()=>setSettings(p=>({...p,templateId:t.id,templateName:t.name,theme:t.theme,accent:t.accent,textColor:t.textColor}))} style={{display:'flex',alignItems:'center',gap:12,width:'100%',textAlign:'left',padding:12,marginBottom:12,border:settings.templateId===t.id?'2px solid #16a34a':'1px solid #cbd5e1',borderRadius:13,background:settings.templateId===t.id?'#f0fdf4':'#fff',cursor:'pointer'}}>
    <div style={{width:86,height:125,position:'relative',border:`3px solid ${t.theme}`,borderRadius:10,overflow:'hidden',background:'#fff',flex:'0 0 auto'}}>{t.id==='02'&&<div style={{position:'absolute',top:0,left:'35%',width:'30%',height:18,background:t.theme,clipPath:'polygon(0 0,100% 0,80% 100%,20% 100%)'}}/>}<div style={{height:36,background:t.theme,color:'#fff',fontSize:7,fontWeight:800,textAlign:'center',paddingTop:8,boxSizing:'border-box'}}>IQRA PUBLIC SCHOOL</div><div style={{position:'absolute',top:t.id==='02'?40:42,left:'50%',transform:'translateX(-50%)',width:34,height:34,borderRadius:t.id==='02'?'50%':5,background:'#dbeafe',border:`2px solid ${t.theme}`}}/><div style={{position:'absolute',top:82,left:8,right:8,height:3,background:t.theme}}/><div style={{position:'absolute',top:91,left:8,right:15,height:3,background:'#94a3b8'}}/><div style={{position:'absolute',top:99,left:8,right:10,height:3,background:'#94a3b8'}}/></div>
    <div style={{flex:1}}><b style={{color:'#0f172a'}}>{t.id} · {t.name}</b><div style={{fontSize:12,color:'#64748b',marginTop:5}}>{t.id==='01'?'Classic school ID card · Front + Back':'Lanyard badge · Front + Back'}</div>{settings.templateId===t.id&&<div style={{color:'#15803d',fontWeight:800,fontSize:12,marginTop:7}}>✓ Selected</div>}</div>
   </button>)}
   <div style={{marginTop:15,padding:12,borderRadius:10,background:'#ecfdf5',color:'#166534',fontSize:13,fontWeight:700}}>✓ School Branding: Auto Apply</div>
   <p style={{fontSize:12,color:'#64748b'}}>School logo, name, medium, address, contact, signatures and stamp come from School Branding. Student name, photo, class, section, DOB and contact come from Students.</p>
   <label style={{display:'block',fontWeight:700}}>Preview student<select style={inp} value={current.id||''} onChange={e=>setPreviewId(e.target.value)}>{eligible.map(s=><option key={s.id} value={s.id}>{s.name||'Unnamed'} · {s.className||''} {s.section||''}</option>)}</select></label>
   <button onClick={()=>setTab('students')} style={{...inp,marginTop:10,background:'#eff6ff',color:'#1d4ed8',fontWeight:800}}>Select Students ({selected.length})</button>
  </div>
  <div style={{...box,margin:0,background:'#f8fbff',minWidth:0}}>
   <h3 style={{marginTop:0,background:'#dcfce7',padding:12,borderRadius:10}}>③ Live Preview · Design {settings.templateId} – {settings.templateName}</h3>
   <div style={{display:'flex',gap:16,flexWrap:'wrap',justifyContent:'center',alignItems:'flex-start',padding:'12px 0'}}>
    <div><b style={{display:'block',textAlign:'center',marginBottom:8}}>Front Side</b>{cardVisual(current,'front')}</div>
    {settings.layout==='frontBack'&&<div><b style={{display:'block',textAlign:'center',marginBottom:8}}>Back Side · {awardFor(current)?'Achievement':'School Information'}</b>{cardVisual(current,'back')}</div>}
   </div>
   <div style={{fontSize:12,color:'#64748b',padding:10,background:'#fff',borderRadius:9}}>Student records synced: {eligible.length} · Selected: {selected.length}. Award students automatically receive the achievement back; other students receive school information and instructions.</div>
  </div>
  <div style={{gridColumn:'1 / -1',display:'flex',gap:8,flexWrap:'wrap',justifyContent:'space-between',padding:10,background:'#fff',border:'1px solid #dbe3ee',borderRadius:12}}>
   <button onClick={save} disabled={busy} style={{background:'#07933e',color:'#fff',border:0,borderRadius:9,padding:'12px 18px',fontWeight:800}}>💾 {busy?'Saving…':'Save ID Card Setup'}</button>
   <button onClick={()=>setTab('preview')} style={{...inp,width:'auto',fontWeight:700}}>◉ Preview</button>
   <button onClick={()=>setTab('print')} style={{...inp,width:'auto',fontWeight:700}}>▣ Print / Download</button>
   <button onClick={()=>exportPdf(false,'class')} disabled={busy||!eligible.length} style={{...inp,width:'auto',fontWeight:700}}>⬇ Download All (Class)</button>
   <button onClick={()=>exportPdf(false,'school')} disabled={busy||!allStudentRecords.length} style={{...inp,width:'auto',fontWeight:700}}>⬇ Download All (School)</button>
   <button onClick={()=>exportPdf(true)} disabled={busy||!selected.length} style={{...inp,width:'auto',fontWeight:700}}>↗ Share PDF</button>
   <button onClick={()=>setSettings(defaults)} style={{...inp,width:'auto',fontWeight:700}}>↻ Reset Setup</button>
  </div>
 </div>}
 {tab==='students'&&<div style={box}><h3>Choose class, academic year and students</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}><label>Academic Year<select style={inp} value={year} onChange={e=>setYear(e.target.value)}><option>All Years</option><option>2026-27</option><option>2025-26</option><option>2024-25</option></select></label><label>Class<select style={inp} value={classFilter} onChange={e=>setClassFilter(e.target.value)}><option>All Classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label></div><p>Available students: <b>{eligible.length}</b> · Selected: <b>{selected.length}</b> {studentsLoading?'· Loading…':''}</p><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button onClick={()=>setSelected(eligible.map(s=>s.id))}>Select All</button><button onClick={()=>setSelected([])}>Clear Selection</button></div><div style={{maxHeight:360,overflow:'auto',marginTop:10}}>{eligible.map(s=><label key={s.id} style={{display:'flex',alignItems:'center',gap:10,padding:8,borderBottom:'1px solid #e2e8f0'}}><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(p=>e.target.checked?[...p,s.id]:p.filter(id=>id!==s.id))}/><span style={{flex:1}}>{s.name} · {s.className} {s.section||''} · {s.admissionNo||'No admission no.'}</span></label>)}</div></div>}
 {tab==='individual'&&<div style={box}><h3>Individual Student ID Cards</h3><p>Har student ke saamne Open button dabakar uska complete front/back card dekhein.</p><input style={inp} placeholder="Search student name or admission number" value={studentSearch} onChange={e=>setStudentSearch(e.target.value)}/><div style={{maxHeight:520,overflowY:'auto',marginTop:12}}>{searchedStudents.map(s=><div key={s.id} style={{display:'flex',alignItems:'center',gap:10,padding:10,borderBottom:'1px solid #e2e8f0'}}><div style={{flex:1,minWidth:0}}><b>{s.name||'Unnamed Student'}</b><div style={{fontSize:12,color:'#64748b'}}>{s.className||''} {s.section||''} · {s.admissionNo||'No admission number'}</div></div><button onClick={()=>{setPreviewId(s.id);setTab('preview')}} style={{background:'#1d4ed8',color:'#fff',border:0,borderRadius:8,padding:'9px 14px'}}>Open ID Card</button></div>)}{!searchedStudents.length&&<p>No students found.</p>}</div></div>}
 {tab==='all'&&<div style={box}><h3>All Students – Complete ID Cards</h3><p>{eligible.length} students · Each student's front and back card is shown below. Scroll to view the next student.</p><div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}><label>Academic Year <select style={{...inp,width:'auto'}} value={year} onChange={e=>setYear(e.target.value)}><option>All Years</option><option>2026-27</option><option>2025-26</option><option>2024-25</option></select></label><label>Class <select style={{...inp,width:'auto'}} value={classFilter} onChange={e=>setClassFilter(e.target.value)}><option>All Classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label></div><div style={{display:'grid',gap:18}}>{eligible.map((s,i)=><div key={s.id} style={{...box,margin:0}}><h4>{i+1}. {s.name||'Unnamed Student'} · {s.className||''} {s.section||''}</h4><div style={{display:'flex',gap:14,flexWrap:'wrap',alignItems:'flex-start'}}><div><b>Front Side</b>{cardVisual(s,'front')}</div>{settings.layout==='frontBack'&&<div><b>Back Side · {awardFor(s)?'Achievement':'School Information'}</b>{cardVisual(s,'back')}</div>}</div><button onClick={()=>{setPreviewId(s.id);setTab('preview')}} style={{marginTop:10,padding:'8px 12px',border:0,borderRadius:8,background:'#eff6ff',color:'#1d4ed8'}}>Open this student's card</button></div>)}</div></div>}
 {tab==='preview'&&<div style={box}><h3>Complete ID Card Preview · {current.name||'Student'}</h3><div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',marginBottom:14}}><label>Preview Student <select style={{...inp,width:'auto',minWidth:180}} value={current.id||''} onChange={e=>setPreviewId(e.target.value)}>{eligible.map(s=><option key={s.id} value={s.id}>{s.name} · {s.className} {s.section||''}</option>)}</select></label><label>Class <select style={{...inp,width:'auto'}} value={classFilter} onChange={e=>setClassFilter(e.target.value)}><option>All Classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label></div><div style={{display:'flex',gap:18,flexWrap:'wrap',alignItems:'flex-start'}}><div><h3>Front Side</h3>{cardVisual(current,'front')}</div><div><h3>Back Side · {awardFor(current)?'Achievement Card':'School Information & Instructions'}</h3>{settings.layout==='frontBack'?cardVisual(current,'back'):<p>Back side is disabled in Card Setup.</p>}</div></div><p style={{fontSize:12,color:'#64748b',marginTop:12}}>Award मिलने पर Achievement Card normal back की जगह दिखाई देगा। Award न होने पर School Information और Instructions वाला back दिखेगा।</p></div>}
 {tab==='print'&&<div style={box}><h3>Download & Print</h3><p>Selected: <b>{selected.length}</b> student cards · Size: {settings.cardSize} · Layout: {settings.layout}</p><p style={{color:'#64748b'}}>PDF export creates one print page per student (front and optional back). Confirm PVC printer duplex alignment with a test print before bulk printing.</p><button disabled={busy||!selected.length} onClick={()=>exportPdf()} style={{background:'#1d4ed8',color:'#fff',border:0,borderRadius:8,padding:'12px 18px',fontWeight:800}}>{busy?'Preparing…':'⬇ Download Print-ready PDF'}</button></div>}
 </section>;
}
