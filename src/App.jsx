import React, { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, createUserWithEmailAndPassword as createParentAuthUser, deleteUser as deleteParentAuthUser, signOut as signOutParentAuth } from 'firebase/auth';
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut,
  sendPasswordResetEmail, sendEmailVerification
} from 'firebase/auth';
import {
  addDoc, collection, doc, getDoc, getDocs, getCountFromServer, onSnapshot, setDoc,
  query, updateDoc, where, serverTimestamp, writeBatch
} from 'firebase/firestore';
import { auth, db, storage, firebaseAppInstance } from './firebase';
import { ref as storageRef, uploadBytes } from 'firebase/storage';
import FinanceModule from './FinanceModule.jsx';
import TeachersModule from './TeachersModule.jsx';
import ClassesSectionsModule from './ClassesSectionsModule.jsx';
import SubjectsSyllabusModule from './SubjectsSyllabusModule.jsx';
import TimetableModule from './TimetableModule.jsx';
import AttendanceModule from './AttendanceModule.jsx';
import TeacherAttendanceModule from './TeacherAttendanceModule.jsx';
import ResultsReportCardsModule from './ResultsReportCardsModule.jsx';
import SchoolBrandingModule from './SchoolBrandingModule.jsx';
import IDCardsModule from './IDCardsModule.jsx';
import ParentPortal from './ParentPortal.jsx';
import RolePermissionsModule from './RolePermissionsModule.jsx';
import HomeworkModule from './HomeworkModule.jsx';
import StudentPerformanceModule from './StudentPerformanceModule.jsx';
import { CLASS_LIST, getClassLabel, getClassOptionsWithLegacy, compareClasses, classAliases, normalizeClassKey } from './classSystem.js';
import { canAccessModule } from './permissionAccess.js';

// Prevent startup from hanging while also clearing timeout handles as soon as
// Firebase responds. This avoids leaving unnecessary timers after fast requests.
const withAuthTimeout = (promise, step, ms = 15000) => new Promise((resolve, reject) => {
 const timer = setTimeout(() => reject(new Error(step + ' timed out. Check your internet connection and Firebase configuration.')), ms);
 Promise.resolve(promise).then(
  value => { clearTimeout(timer); resolve(value); },
  error => { clearTimeout(timer); reject(error); }
 );
});

const groups = [
 {title:'Super Admin',icon:'👑',items:[['Dashboard','📊'],['Schools Management','🏫'],['School Admins','👨‍💼'],['Subscription & Plans','💳'],['System Settings','⚙️']]},
 {title:'Academic Management',icon:'🎓',items:[['Students','👨‍🎓'],['Admission','📝'],['Teachers & Staff','👩‍🏫'],['Teacher Attendance','🗓️'],['Classes & Sections','🏷️'],['Subjects & Syllabus','📚'],['Timetable','🗓️'],['Attendance','✅'],['Examinations','📋'],['Results & Report Cards','🏆'],['Student Performance & Progress','📈'],['Homework','📖']]},
 {title:'Finance Management',icon:'💰',items:[['Fee Collection','💳'],['Fee Structure','🧮'],['Fee Dues','⏳'],['Fee Defaulter Management','🚩'],['Student Ledger','📒'],['Fee Receipts','🧾'],['Discount & Scholarship','🎁'],['Expenses','💸'],['Financial Reports','📈']]},
 {title:'Communication',icon:'📢',items:[['Parent Portal','👨‍👩‍👧'],['Student Portal','🎒'],['Notices','📣'],['SMS & Notifications','✉️'],['Online Messages','💬'],['Homework Updates','📘']]},
 {title:'Other Services',icon:'🧰',items:[['School Branding','🎨'],['Certificates','📜'],['ID Cards','🪪'],['Library','📚'],['Transport','🚌'],['Inventory','📦'],['Staff Payroll','💵'],['Backup & Security','🛡️'],['Reports & Analytics','📊']]}
];
const getPermissionUsers=config=>({...((config?.users&&typeof config.users==='object')?config.users:{})});
const parseStudentImportCsv=text=>{
 const rows=[];let row=[],cell='',quoted=false;const src=String(text||'').replace(/^\uFEFF/,'');
 for(let i=0;i<src.length;i++){const ch=src[i],next=src[i+1];if(ch==='\"'&&quoted&&next==='\"'){cell+='\"';i++;}else if(ch==='\"'){quoted=!quoted;}else if(ch===','&&!quoted){row.push(cell);cell='';}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&next==='\n')i++;row.push(cell);if(row.some(v=>String(v).trim()))rows.push(row);row=[];cell='';}else cell+=ch;}row.push(cell);if(row.some(v=>String(v).trim()))rows.push(row);
 if(rows.length<2)return [];const headers=rows.shift().map(h=>String(h||'').trim().toLowerCase().replace(/[^a-z0-9]/g,''));const pick=(r,names)=>{const ix=headers.findIndex(h=>names.includes(h));return ix<0?'':String(r[ix]||'').trim();};
 return rows.map(r=>({name:pick(r,['name','studentname','pupilname']),className:pick(r,['classname','class','grade']),fatherName:pick(r,['fathername','father','guardian','guardianname']),motherName:pick(r,['mothername','mother']),address:pick(r,['address','studentaddress','homeaddress'])})).filter(x=>x.name&&x.className);
};
const blankStudent={name:'',parentLoginPassword:'',admissionNo:'',penNumber:'',aadhaarLast4:'',studentAadhaar:'',fatherAadhaar:'',motherAadhaar:'',fatherOccupation:'',motherOccupation:'',admissionDate:'',fatherName:'',motherName:'',className:'',section:'',dob:'',gender:'',phone:'',whatsapp:'',address:'',village:'',postOffice:'',district:'',state:'',pinCode:'',previousSchool:'',previousClass:'',birthCertificate:'',transferCertificate:'',email:'',academicYear:'2026-27',admissionType:'New Admission',admissionFee:'3000',renewalFee:'2000',admissionFeeStatus:'Pending',examFee:'0',examFeeStatus:'Pending',monthlySchoolFee:'',transportOpted:'No',vanRoute:'',vanStartDate:'',monthlyVanFee:'0',otherFeeName:'',otherFeeAmount:'0'};

const ADMISSION_COMPLETION_FIELD_GROUPS = [
 {title:'Part 1 – Student Details',fields:[['Student Name','name'],['Student Photo','studentPhoto'],['Date of Birth','dob'],['Gender','gender'],['Class','className'],['Section','section'],['Student Aadhaar Number','studentAadhaar'],['Student WhatsApp Number','whatsapp']]},
 {title:'Part 2 – Parents Details',fields:[['Father Name','fatherName'],['Mother Name','motherName'],['Father Mobile Number','phone'],['Father Aadhaar Number','fatherAadhaar'],['Mother Aadhaar Number','motherAadhaar'],['Father Occupation','fatherOccupation'],['Mother Occupation','motherOccupation']]},
 {title:'Part 3 – Address',fields:[['Full Address','address'],['Village / Mohalla','village'],['Post Office','postOffice'],['District','district'],['State','state'],['PIN Code','pinCode']]},
 {title:'Part 4 – School Records',fields:[['Admission Number','admissionNo'],['PEN Number','penNumber'],['Admission Date','admissionDate'],['Academic Session','academicYear'],['Roll Number','rollNumber'],['Previous School','previousSchool'],['Previous Class','previousClass'],['Birth Certificate','birthCertificate'],['Transfer Certificate','transferCertificate']]},
 {title:'Part 5 – Fee Structure',fields:[['Admission Type','admissionType'],['Admission Fee','admissionFee'],['Renewal Fee','renewalFee'],['Admission Fee Status','admissionFeeStatus'],['Monthly School Fee','monthlySchoolFee'],['Transport Required','transportOpted'],['Van Route','vanRoute'],['Monthly Van Fee','monthlyVanFee'],['Other Fee Name','otherFeeName'],['Other Fee Amount','otherFeeAmount'],['Annual Exam Fee','examFee'],['Exam Fee Status','examFeeStatus']]}
];
const DEFAULT_ADMISSION_REQUIRED_FIELDS = ['name','studentPhoto','dob','gender','className','section','fatherName','motherName','phone','address','village','district','admissionNo','admissionDate','academicYear','monthlySchoolFee'];
const inputStyle={width:'100%',padding:11,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',fontSize:14,background:'#fff'};
const labelStyle={display:'block',fontWeight:600,fontSize:13,color:'#334155',marginBottom:6};
const primary={background:'#2457d6',color:'#fff',border:0,borderRadius:8,padding:'10px 15px',fontWeight:700,cursor:'pointer'};
const secondary={background:'#eef2ff',color:'#1e40af',border:0,borderRadius:8,padding:'10px 13px',fontWeight:600,cursor:'pointer'};
const danger={background:'#fee2e2',color:'#b91c1c',border:0,borderRadius:8,padding:'9px 12px',fontWeight:600,cursor:'pointer'};
const APP_OWNER_UID='axjtzbtoMzXJlqHUdUgZykDYgSw2';
const normalizeParentPhone=value=>{let digits=String(value||'').replace(/\D/g,'');if(digits.length===10)digits='91'+digits;return digits;};
const parentAuthEmail=value=>`parent${normalizeParentPhone(value)}@parents.schoolmanagerpro.app`;
const schoolAdminAuthEmail=value=>`admin${normalizeParentPhone(value)}@admins.schoolmanagerpro.app`;
const teacherAuthEmail=value=>`teacher${normalizeParentPhone(value)}@teachers.schoolmanagerpro.app`;
const isValidIndianMobile=value=>/^(91)?[6-9]\d{9}$/.test(normalizeParentPhone(value));
const friendly=e=>e?.code==='auth/email-already-in-use'?'This email is already registered.':e?.code==='auth/weak-password'?'Password must contain at least 6 characters.':e?.code==='permission-denied'?'Permission denied. Please publish the supplied Firestore Rules.':e?.message||'Something went wrong.';

// Compress student photos in the browser and store them in a school-scoped
// Firestore document. This avoids Firebase Cloud Storage / Blaze billing.
async function compressStudentPhoto(file) {
 const imageUrl = URL.createObjectURL(file);
 try {
  const image = new Image();
  image.src = imageUrl;
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;});
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,900/Math.max(image.width,image.height));
  canvas.width=Math.max(1,Math.round(image.width*scale));
  canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const quality of [0.78,0.66,0.55,0.45]) {
   const dataUrl=canvas.toDataURL('image/jpeg',quality);
   if(dataUrl.length<=330000) return dataUrl;
  }
  throw new Error('Photo could not be compressed below the safe Firestore size. Please choose a smaller photo.');
 } finally { URL.revokeObjectURL(imageUrl); }
}

// Student list photo: resolve the saved Firebase Storage path and fall back
// safely to the student's initial when no photo is available.
function StudentListAvatar({ studentId, photoUrl: savedPhotoUrl, name, onPhotoFound }) {
 const [resolvedUrl,setResolvedUrl]=useState(savedPhotoUrl||'');
 useEffect(()=>{
  let active=true;
  setResolvedUrl(savedPhotoUrl||'');
  if(savedPhotoUrl||!studentId)return ()=>{active=false;};
  getDoc(doc(db,'studentPhotos',studentId)).then(snap=>{
   if(active&&snap.exists()&&snap.data().photoDataUrl){setResolvedUrl(snap.data().photoDataUrl);onPhotoFound?.();}
  }).catch(error=>console.warn('Student photo could not be loaded:',studentId,error?.code||error));
  return ()=>{active=false;};
 },[studentId,savedPhotoUrl]);
 const initial=String(name||'S').trim().charAt(0).toUpperCase()||'S';
 return resolvedUrl
  ? <img src={resolvedUrl} alt={name?`${name} photo`:'Student photo'} style={{width:38,height:38,borderRadius:'50%',objectFit:'cover',flexShrink:0,border:'1px solid #cbd5e1'}} onError={()=>setResolvedUrl('')}/>
  : <div aria-label="No student photo" style={{width:38,height:38,borderRadius:'50%',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,background:'#dbeafe',color:'#1d4ed8',fontWeight:800,fontSize:15,border:'1px solid #bfdbfe'}}>{initial}</div>;
}

export default function App(){
 const [user,setUser]=useState(null),[profile,setProfile]=useState(null),[checking,setChecking]=useState(true);
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[authError,setAuthError]=useState(''),[loginLoading,setLoginLoading]=useState(false),[showRegister,setShowRegister]=useState(false),[forgotMode,setForgotMode]=useState(false),[showTeacherRegister,setShowTeacherRegister]=useState(false);
 const [selectedLoginRole,setSelectedLoginRole]=useState('schooladmin');
 const selectedLoginRoleRef=useRef('schooladmin');
 const [reg,setReg]=useState({schoolName:'',schoolCode:'',address:'',adminName:'',email:'',phone:'',password:''});
 const [active,setActiveState]=useState('Dashboard'),[queryText,setQueryText]=useState(''),[school,setSchool]=useState('All Schools'),[mobileNavOpen,setMobileNavOpen]=useState(false);
 const navigationHistory=useRef([]);
 const setActive=(next)=>{
  // Keep navigation-history mutations OUTSIDE React state updater callbacks.
  // React StrictMode may invoke updater callbacks more than once in development.
  const destination=typeof next==='function'?next(active):next;
  if(!destination)return;

  // Dashboard is a destination, not a page in the Back stack.
  // Clear stale module entries whenever the user explicitly returns home.
  if(destination==='Dashboard'){
   navigationHistory.current=[];
   if(active!=='Dashboard')setActiveState('Dashboard');
   return;
  }

  if(destination===active)return;
  navigationHistory.current.push(active);
  setActiveState(destination);
 };
 const goBack=()=>{
  // Restore the most recently visited module without adding another history entry.
  let previous=navigationHistory.current.pop();
  while(previous===active && navigationHistory.current.length){
   previous=navigationHistory.current.pop();
  }
  setActiveState(previous || 'Dashboard');
 };
 const [schools,setSchools]=useState([{id:'legacy-ips',name:'Iqra Public School',code:'IPS001',city:'Gadayipur, Mauaima, Prayagraj',status:'Active',legacy:true},{id:'legacy-ips2',name:'ips2',code:'IPS002',city:'',status:'Active',legacy:true}]);
 const [students,setStudents]=useState([]),[studentsLoading,setStudentsLoading]=useState(false),[studentError,setStudentError]=useState('');
 const [admissionRequiredFields,setAdmissionRequiredFields]=useState(DEFAULT_ADMISSION_REQUIRED_FIELDS),[showCompletionSettings,setShowCompletionSettings]=useState(false),[savingCompletionSettings,setSavingCompletionSettings]=useState(false),[completionSettingsMessage,setCompletionSettingsMessage]=useState('');
 const [academicSessions,setAcademicSessions]=useState([]),[schoolClassSetup,setSchoolClassSetup]=useState([]),[academicSetupLoading,setAcademicSetupLoading]=useState(false);
 const [schoolStudentCounts,setSchoolStudentCounts]=useState({}),[schoolCountsLoading,setSchoolCountsLoading]=useState(false);
 const [studentSearch,setStudentSearch]=useState(''),[studentClassFilter,setStudentClassFilter]=useState('All Classes');
 const [showStudentDownload,setShowStudentDownload]=useState(false),[downloadScope,setDownloadScope]=useState('all'),[downloadClass,setDownloadClass]=useState(''),[downloadStudentId,setDownloadStudentId]=useState(''),[downloadStatus,setDownloadStatus]=useState('All'),[downloadParts,setDownloadParts]=useState([1,2,3,4,5]),[downloadFormat,setDownloadFormat]=useState('combined'),[downloadingStudents,setDownloadingStudents]=useState(false);
 const [showStudentForm,setShowStudentForm]=useState(false),[studentForm,setStudentForm]=useState(blankStudent),[editingStudent,setEditingStudent]=useState(null),[viewStudent,setViewStudent]=useState(null),[savingStudent,setSavingStudent]=useState(false);
 const [parentPasswordVisible,setParentPasswordVisible]=useState(false);
 const [parentLinkPrompt,setParentLinkPrompt]=useState(null);
 const [studentPhotoFile,setStudentPhotoFile]=useState(null),[studentPhotoPreview,setStudentPhotoPreview]=useState(''),[aadhaarFrontFile,setAadhaarFrontFile]=useState(null),[aadhaarBackFile,setAadhaarBackFile]=useState(null);
 const [admissionFormStep,setAdmissionFormStep]=useState(1),[aadhaarVisibility,setAadhaarVisibility]=useState({student:false,father:false,mother:false});
 const [showDataTransfer,setShowDataTransfer]=useState(false),[dataTransferTab,setDataTransferTab]=useState('export'),[dataTransferTypes,setDataTransferTypes]=useState(['students']),[dataTransferYear,setDataTransferYear]=useState('2026-27'),[dataTransferClass,setDataTransferClass]=useState('All Classes'),[dataTransferFormat,setDataTransferFormat]=useState('json'),[dataTransferBusy,setDataTransferBusy]=useState(false),[dataTransferMessage,setDataTransferMessage]=useState('');
 const [showStudentImport,setShowStudentImport]=useState(false),[studentImportRows,setStudentImportRows]=useState([]),[studentImportFile,setStudentImportFile]=useState(''),[studentImportType,setStudentImportType]=useState('Renewal'),[studentImportBusy,setStudentImportBusy]=useState(false),[studentImportError,setStudentImportError]=useState('');
 const [transferStudent,setTransferStudent]=useState(null),[transferForm,setTransferForm]=useState({leavingDate:new Date().toISOString().slice(0,10),reason:'',newSchoolName:'',newSchoolAddress:'',remarks:''}),[transferBusy,setTransferBusy]=useState(false),[studentStatusFilter,setStudentStatusFilter]=useState('Active');
 const [schoolForm,setSchoolForm]=useState({name:'',code:'',city:''}),[showAddSchool,setShowAddSchool]=useState(false);
const [schoolManagementSearch,setSchoolManagementSearch]=useState(''),[schoolManagementStatus,setSchoolManagementStatus]=useState('All');
 const registrationInProgress=useRef(false);
 const [schoolAction,setSchoolAction]=useState(null),[typedSchoolName,setTypedSchoolName]=useState(''),[schoolActionBusy,setSchoolActionBusy]=useState(false);
 const [profileEdit,setProfileEdit]=useState({name:'',city:'',phone:'',adminName:''});
 const [profileRequests,setProfileRequests]=useState([]),[myProfileRequests,setMyProfileRequests]=useState([]);
 const [permissionDoc,setPermissionDoc]=useState(null),[permissionDocLoading,setPermissionDocLoading]=useState(false);
 const [permissionFocusUid,setPermissionFocusUid]=useState('');
 const [linkedChildrenCount,setLinkedChildrenCount]=useState(null);
 const [profileRequestBusy,setProfileRequestBusy]=useState(false);

 useEffect(()=>onAuthStateChanged(auth,async current=>{
  if(registrationInProgress.current){setChecking(false);return;}
  if(!current){setUser(null);setProfile(null);setChecking(false);return;}
  let authStage='Loading account profile';
  let p=null;
  let verifiedSchoolData=null;
  try{
   let snap=await withAuthTimeout(getDoc(doc(db,'users',current.uid)),'Loading account profile');
   p=snap.exists()?snap.data():null;
   if(p?.role==='teacher'){
    authStage='Verifying teacher record';
    const teacherSnap=await withAuthTimeout(getDoc(doc(db,'teachers',p.teacherId)),'Verifying teacher record');
    if(!teacherSnap.exists()) throw new Error('Teacher record not found. Contact your School Admin.');
    let td=teacherSnap.data();
    // Do not call a Cloud Function during Teacher sign-in. Cloud Functions
    // require the Firebase Blaze plan; the Spark/free plan must still allow a
    // verified legacy-email Teacher account to sign in and read permitted data.
    const expectedTeacherLogin=(td.teacherLoginEmail||td.email||'').toLowerCase();
    const teacherIdentityValid=td.teacherLoginEmail ? expectedTeacherLogin===(current.email||'').toLowerCase() : current.emailVerified && expectedTeacherLogin===(current.email||'').toLowerCase();
    if(td.teacherAuthUid!==current.uid || td.status!=='Active' || !teacherIdentityValid) throw new Error('Teacher login is not active or no longer linked. Contact your School Admin.');
    authStage='Verifying school access';
    const schoolSnap=await withAuthTimeout(getDoc(doc(db,'schools',td.schoolId)),'Verifying teacher school');
    if(!schoolSnap.exists()||schoolSnap.data().status!=='Active') throw new Error('Your school is not active. Contact your School Admin.');
    verifiedSchoolData=schoolSnap.data();
    p={...p,...td,role:'teacher',teacherId:p.teacherId,schoolId:td.schoolId,schoolName:td.schoolName||verifiedSchoolData.name||p.schoolName||'',displayName:td.name||p.displayName,email:current.email};
   }
   // Recover registrations where Auth and the school record were created but the user profile write was interrupted.
   if(!p){
    const owned=await withAuthTimeout(getDocs(query(collection(db,'schools'),where('ownerUid','==',current.uid))),'Recovering school account');
    if(owned.size===1){
     const schoolDoc=owned.docs[0], sd=schoolDoc.data();
     p={role:'schooladmin',schoolId:schoolDoc.id,schoolName:sd.name||'',email:current.email||'',contactEmail:sd.contactEmail||'',phone:sd.adminPhone||sd.phone||'',displayName:sd.adminName||'',createdAt:serverTimestamp()};
     await withAuthTimeout(setDoc(doc(db,'users',current.uid),p),'Saving recovered account profile');
    }
   }
   if(!p){
    if(!current.emailVerified) throw new Error('Please verify your email first. Open the verification link sent to your email, then log in again.');
    const teacherSnap=await withAuthTimeout(getDocs(query(collection(db,'teachers'),where('email','==',(current.email||'').toLowerCase()),where('status','==','Active'))),'Finding teacher account');
    if(teacherSnap.size!==1) throw new Error(teacherSnap.empty?'No active teacher record matches this verified email. Ask your School Admin to add your email in Teachers & Staff.':'More than one active teacher record uses this email. Ask your School Admin to correct duplicate records.');
    const teacherDoc=teacherSnap.docs[0], td=teacherDoc.data();
    if(td.teacherAuthUid && td.teacherAuthUid!==current.uid) throw new Error('This teacher record is already linked to another login. Contact your School Admin.');
    // The teacher query is allowed only for an Active teacher record in an Active school.
    if(!td.teacherAuthUid) await withAuthTimeout(updateDoc(doc(db,'teachers',teacherDoc.id),{teacherAuthUid:current.uid,loginLinkedAt:serverTimestamp()}),'Linking teacher account');
    p={...td,role:'teacher',teacherId:teacherDoc.id,schoolId:td.schoolId,schoolName:td.schoolName||'',displayName:td.name||current.email,email:current.email};
    await withAuthTimeout(setDoc(doc(db,'users',current.uid),{role:'teacher',teacherId:teacherDoc.id,schoolId:td.schoolId,schoolName:p.schoolName,displayName:p.displayName,email:current.email,createdAt:serverTimestamp()}),'Saving teacher profile');
   }
   if(!['superadmin','schooladmin','teacher','parent'].includes(p.role)) throw new Error('This account has no permitted role.');
   // Block all normal school users when their school is not Active.
   if(p.role!=='superadmin') {
    authStage='Checking whether the school is active';
    if(!p.schoolId) throw new Error('This account is not linked to a school. Contact the School Admin.');
    if(!verifiedSchoolData){
     const accessSchool=await withAuthTimeout(getDoc(doc(db,'schools',p.schoolId)),'Checking school access');
     if(!accessSchool.exists()||accessSchool.data().status!=='Active') throw new Error('This school is currently blocked or inactive. Contact the App Owner.');
     verifiedSchoolData=accessSchool.data();
    } else if(verifiedSchoolData.status!=='Active') {
     throw new Error('This school is currently blocked or inactive. Contact the App Owner.');
    }
    // School Admin keeps the registered Gmail login; never migrate it to mobile-based credentials.
   }
   const selectedRole=selectedLoginRoleRef.current;
   const roleMatches=selectedRole==='appowner'?(p.role==='superadmin'&&current.uid===APP_OWNER_UID):p.role===selectedRole;
   if(!roleMatches) throw new Error('This account is not registered as '+({appowner:'App Owner',schooladmin:'School Admin',teacher:'Teacher',parent:'Parent'}[selectedRole]||'the selected role')+'. Please choose the correct role above.');
   if(p.role==='teacher' && (!p.teacherId||!p.schoolId)) throw new Error('Teacher account is not linked correctly. Contact your School Admin.');
   if(p.role==='parent') {
    authStage='Checking Parent school profile';
    if(!p.schoolId) throw new Error('Parent account is not linked to a school. Contact your School Admin.');
    // The common school-access check above already verified this school's status.
    // Reuse that result instead of making a duplicate Firestore read.
    if(!verifiedSchoolData||verifiedSchoolData.status!=='Active') throw new Error('Your school is not active. Contact your School Admin.');
    authStage='Finding students linked to this Parent account';
    const linkedChildren=await withAuthTimeout(getDocs(query(collection(db,'students'),where('schoolId','==',p.schoolId),where('parentUid','==',current.uid))),'Finding linked children');
    if(linkedChildren.empty) throw new Error('No child is linked to this Parent Login. Contact your School Admin.');
    p={...p,schoolName:p.schoolName||verifiedSchoolData.name||'',email:current.email||p.email||''};
   }
   setUser(current);setProfile(p);if(p?.role==='parent')setActive('Parent Portal');setAuthError('');
  }catch(e){setUser(null);setProfile(null);const detail=e?.code==='permission-denied'?'Missing or insufficient permissions.':(e.message||'Account verification failed.');setAuthError((p?.role==='parent'?'Parent login failed while '+authStage+': ':'')+detail);setChecking(false);try{await withAuthTimeout(signOut(auth),'Signing out invalid session',8000);}catch(signOutError){console.warn('Sign-out after account verification error:',signOutError);}}
  finally{setChecking(false);}
 }),[]);

 useEffect(()=>{
  if(!user||profile?.role!=='superadmin')return;
  return onSnapshot(collection(db,'schools'),snap=>{
   const cloud=snap.docs.map(d=>({id:d.id,...d.data()}));
   setSchools(prev=>[...prev.filter(s=>s.legacy),...cloud]);
  },e=>setAuthError('Schools load error: '+e.message));
 },[user,profile]);

 useEffect(()=>{
  if(!user||profile?.role!=='schooladmin'||!profile?.schoolId)return;
  return onSnapshot(doc(db,'schools',profile.schoolId),snap=>{
   if(snap.exists()){const s={id:snap.id,...snap.data()};setSchools(prev=>[...prev.filter(x=>x.id!==s.id),s]);}
  },e=>setAuthError('School status check failed: '+e.message));
 },[user,profile]);

 const completionSettingsSchoolId=profile?.role==='superadmin'?(school==='All Schools'?'':school):(profile?.schoolId||'');
 useEffect(()=>{
  if(!user||!completionSettingsSchoolId)return;
  setAdmissionRequiredFields(DEFAULT_ADMISSION_REQUIRED_FIELDS);
  return onSnapshot(doc(db,'schoolAdmissionCompletionSettings',completionSettingsSchoolId),snap=>{
   const saved=snap.exists()?snap.data()?.requiredFields:null;
   setAdmissionRequiredFields(Array.isArray(saved)?saved:DEFAULT_ADMISSION_REQUIRED_FIELDS);
  },error=>console.warn('Admission completion settings could not be loaded:',error));
 },[user,completionSettingsSchoolId]);

 useEffect(()=>{
  if(!user||!profile)return;
  const requestsRef=collection(db,'schoolProfileUpdateRequests');
  if(profile.role==='superadmin'){
   const q=query(requestsRef,where('status','==','Pending'));
   return onSnapshot(q,snap=>setProfileRequests(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setAuthError('Profile requests load error: '+e.message));
  }
  if(profile.role==='schooladmin'&&profile.schoolId){
   const q=query(requestsRef,where('schoolId','==',profile.schoolId));
   return onSnapshot(q,snap=>setMyProfileRequests(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setAuthError('Your profile requests load error: '+e.message));
  }
 },[user,profile]);

 useEffect(()=>{
  if(!user||!profile)return;
  if(profile.role==='parent'){setStudents([]);setStudentsLoading(false);setStudentError('');return;}
  // Never combine student records from different schools in the student workspace.
  if(profile.role==='superadmin'&&school==='All Schools'){
   setStudents([]);setStudentsLoading(false);setStudentError('');
   return;
  }
  const targetSchool=profile.role==='superadmin'?school:profile.schoolId;
  if(!targetSchool){setStudents([]);setStudentsLoading(false);return;}
  // Start every account/school load from a clean state. Never let records
  // cached by a previous School Admin session appear as Teacher results.
  setStudents([]);setStudentsLoading(true);setStudentError('');
  if(profile.role==='teacher'){
   // Spark-plan compatible Teacher loader: read only the explicitly granted
   // classes through Firestore. No callable Cloud Function is required.
   if(permissionDocLoading){setStudentsLoading(true);return;}
   if(permissionDoc?.__loadError){
    setStudents([]);setStudentsLoading(false);
    setStudentError('Teacher permissions could not be loaded. Ask the School Admin to check the saved permissions.');
    return;
   }
   const config=permissionDoc||{};
   const currentUsers=config.users&&typeof config.users==='object'?config.users:{};
   const usableRecord=r=>!!r&&typeof r==='object'&&(!!r.permissions||Array.isArray(r.classAccess));
   let grant=usableRecord(currentUsers[user.uid])?currentUsers[user.uid]:null;
   const assigned=Array.isArray(profile.classes)?profile.classes:[];
   // Match Firestore Rules: when no individual/legacy classAccess override is
   // saved, the teacher's own assigned classes are the default allowed scope.
   // An explicitly saved empty array remains an intentional deny-all setting.
   const savedClassAccess=Array.isArray(grant?.classAccess)?grant.classAccess:assigned;
   const allowedClasses=assigned.filter(c=>savedClassAccess.some(v=>normalizeClassKey(v)===normalizeClassKey(c)));
   if(!allowedClasses.length){
    setStudents([]);setStudentsLoading(false);
    setStudentError('No saved Class Access was found for this Teacher. School Admin must save the assigned class permission.');
    return;
   }
   const individual=grant?.permissions||{};
   const roles=config.roles||config.rolePermissions||{};
   const rolePermissions=roles.teacher||roles.Teacher||{};
   const legacy=profile.permissions||{};
   const canView=(moduleName,action='View')=>{
    const userModule=individual[moduleName]||{};
    const roleModule=rolePermissions[moduleName]||{};
    if(Object.prototype.hasOwnProperty.call(userModule,action))return userModule[action]===true;
    if(Object.prototype.hasOwnProperty.call(roleModule,action))return roleModule[action]===true;
    return action==='View'&&['Dashboard','Students','Attendance','Results & Report Cards','Homework','Timetable','Teacher Attendance','Subjects & Syllabus','Student Performance & Progress','Admission'].includes(moduleName);
   };
   const hasStudentReadPermission=
    canView('Students')||canView('Admission')||canView('Attendance')||
    canView('Student Performance & Progress')||canView('Fee Status')||canView('Fee Collection')||
    canView('Admission','Add');
   if(!hasStudentReadPermission){
    setStudents([]);setStudentsLoading(false);
    setStudentError('School Admin has not granted View permission for student records.');
    return;
   }
   // Query only the exact class labels saved on the Teacher profile.
   // Expanding every class into legacy aliases can make Firestore evaluate
   // extra queries that are not explicitly granted by the Rules. A single
   // rejected alias previously caused Promise.all() to discard every valid
   // class result and display zero students.
   const classNames=[...new Set(allowedClasses.map(value=>String(value??'').trim()).filter(Boolean))];
   let cancelled=false;
   (async()=>{
    try{
     const results=await Promise.allSettled(classNames.map(className=>getDocs(query(
      collection(db,'students'),
      where('schoolId','==',targetSchool),
      where('className','==',className)
     ))));
     const merged=new Map();
     const failures=[];
     results.forEach((result,index)=>{
      if(result.status==='rejected'){
       failures.push({className:classNames[index],error:result.reason});
       return;
      }
      result.value.docs.forEach(d=>{
       const row=d.data();
       if(row.schoolId===targetSchool&&allowedClasses.some(c=>normalizeClassKey(c)===normalizeClassKey(row.className)))
        merged.set(d.id,{id:d.id,...row});
      });
     });
     if(failures.length) console.warn('Some assigned teacher class queries were denied:',failures);
     if(!cancelled){
      setStudents([...merged.values()]);
      setStudentsLoading(false);
      setStudentError(failures.length&&!merged.size
       ? 'Students data load failed for assigned classes: '+failures.map(x=>x.className).join(', ')+'. '+(failures[0].error?.message||'Firestore permission denied')+(failures[0].error?.code?' ('+failures[0].error.code+')':'')
       : (failures.length?'Some assigned classes could not be loaded: '+failures.map(x=>x.className).join(', '):''));
     }
    }catch(error){
     console.error('Teacher Firestore student queries failed:',error);
     if(!cancelled){
      setStudents([]);setStudentsLoading(false);
      setStudentError('Students data load failed: '+(error?.message||'Firestore read failed')+(error?.code?' ('+error.code+')':''));
     }
    }
   })();
   return()=>{cancelled=true;};
  }
  const q=query(collection(db,'students'),where('schoolId','==',targetSchool));
  return onSnapshot(q,snap=>{setStudents(snap.docs.map(d=>({id:d.id,...d.data()})));setStudentsLoading(false);},e=>{setStudentError('Students data load failed: '+e.message);setStudentsLoading(false);});
 },[user,profile,school,permissionDoc,permissionDocLoading]);

 // Load the selected school's academic session and its configured classes/sections.
 // This keeps the Admission form connected to the same setup used by Classes & Sections.
 useEffect(()=>{
  if(!user||!profile||profile.role==='parent'){setAcademicSessions([]);setSchoolClassSetup([]);setAcademicSetupLoading(false);return;}
  const targetSchool=profile.role==='superadmin'?school:profile.schoolId;
  if(!targetSchool||targetSchool==='All Schools'){
   setAcademicSessions([]);setSchoolClassSetup([]);setAcademicSetupLoading(false);return;
  }
  setAcademicSessions([]);setSchoolClassSetup([]);
  setAcademicSetupLoading(true);
  // Teacher class-section reads must wait for the saved permission document
  // and must query only explicitly assigned classes. Firestore Rules are not
  // filters, so a schoolId-only query is rejected for a restricted teacher.
  if(profile.role==='teacher'&&(permissionDocLoading||permissionDoc===null)){
   setAcademicSetupLoading(true);
   return;
  }
  const sessionsQuery=query(collection(db,'academicSessions'),where('schoolId','==',targetSchool));
  let sessionsReady=false,classesReady=false;
  const finishLoading=()=>{if(sessionsReady&&classesReady)setAcademicSetupLoading(false);};
  const unsubSessions=onSnapshot(sessionsQuery,snap=>{
   setAcademicSessions(snap.docs.map(d=>({id:d.id,...d.data()})));
   sessionsReady=true;finishLoading();
  },e=>{setStudentError('Academic sessions could not be loaded: '+friendly(e));sessionsReady=true;finishLoading();});
  let classStops=[];
  if(profile.role==='teacher'){
   const config=permissionDoc||{};
   const users=getPermissionUsers(config);
   const userRecord=users[user?.uid]||Object.values(users).find(record=>record&&record.permissions&&(
    (profile?.teacherId&&record.teacherId===profile.teacherId)||record.authUid===user?.uid||record.uid===user?.uid
   ));
   const savedAccess=Array.isArray(userRecord?.classAccess)?userRecord.classAccess:(Array.isArray(profile?.classes)?profile.classes:[]);
   const assigned=Array.isArray(profile?.classes)?profile.classes:[];
   const allowed=assigned.filter(name=>savedAccess.some(value=>normalizeClassKey(value)===normalizeClassKey(name)));
   const roleModules=config.roles?.teacher||config.rolePermissions?.teacher||config.roles?.Teacher||config.rolePermissions?.Teacher||{};
   const individualModules=userRecord?.permissions||{};
   const hasClassRead=['Classes & Sections','Admission'].some(moduleName=>{
    const userActions=individualModules[moduleName]||{};
    const roleActions=roleModules[moduleName]||{};
    return userActions.View===true||roleActions.View===true||
      (moduleName==='Admission'&&(userActions.Add===true||roleActions.Add===true));
   })||profile?.permissions?.['Classes & Sections: View']===true||profile?.permissions?.['Admission: View']===true||profile?.permissions?.['Admission: Add']===true;
   if(hasClassRead&&allowed.length){
    let received=0;const classMap=new Map();
    allowed.forEach(className=>{
     const classQuery=query(collection(db,'schoolClasses'),where('schoolId','==',targetSchool),where('className','==',className));
     const stop=onSnapshot(classQuery,snap=>{
      classMap.set(className,snap.docs.map(d=>({id:d.id,...d.data()})));
      received++;setSchoolClassSetup([...new Map([...classMap.values()].flat().map(item=>[item.id,item])).values()]);
      if(received>=allowed.length){classesReady=true;finishLoading();}
     },e=>{
      received++;setStudentError(previous=>previous||'Class sections could not be loaded: '+friendly(e));
      if(received>=allowed.length){classesReady=true;finishLoading();}
     });
     classStops.push(stop);
    });
   }else{setSchoolClassSetup([]);classesReady=true;}
  }else{
   const classesQuery=query(collection(db,'schoolClasses'),where('schoolId','==',targetSchool));
   const stop=onSnapshot(classesQuery,snap=>{
    setSchoolClassSetup(snap.docs.map(d=>({id:d.id,...d.data()})));
    classesReady=true;finishLoading();
   },e=>{setStudentError('Class sections could not be loaded: '+friendly(e));classesReady=true;finishLoading();});
   classStops.push(stop);
  }
  return ()=>{unsubSessions();classStops.forEach(stop=>stop());};
 },[user,profile,school,permissionDoc,permissionDocLoading]);

 useEffect(()=>{
  if(!user||profile?.role!=='superadmin')return;
  let cancelled=false;
  const loadCounts=async()=>{
   setSchoolCountsLoading(true);
   try{
    const online=schools.filter(s=>!s.legacy&&!['Archived','Deleted'].includes(s.status));
    const pairs=await Promise.all(online.map(async s=>{
     const snap=await getCountFromServer(query(collection(db,'students'),where('schoolId','==',s.id)));
     return [s.id,snap.data().count];
    }));
    if(!cancelled)setSchoolStudentCounts(Object.fromEntries(pairs));
   }catch(e){if(!cancelled)setAuthError('School-wise student counts could not be loaded: '+e.message);}
   finally{if(!cancelled)setSchoolCountsLoading(false);}
  };
  loadCounts();
  return ()=>{cancelled=true;};
 },[user,profile,schools]);

 const handleLogin=async e=>{e.preventDefault();setAuthError('');if(selectedLoginRole==='student'){setAuthError('Student Login is not enabled yet. Student account linking and Student Portal access must be configured first.');return;}setLoginLoading(true);try{let loginId='';if(selectedLoginRole==='appowner'||selectedLoginRole==='schooladmin'){loginId=email.trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(loginId))throw new Error(selectedLoginRole==='schooladmin'?'Enter the registered School Admin Gmail ID.':'Enter the App Owner email address.');}else{if(!isValidIndianMobile(email))throw new Error('Enter a valid 10-digit registered mobile number.');loginId=selectedLoginRole==='parent'?parentAuthEmail(email):teacherAuthEmail(email);}await signInWithEmailAndPassword(auth,loginId,password);}catch(e){setAuthError(e?.code==='auth/invalid-credential'?(selectedLoginRole==='schooladmin'?'Gmail ID or password is incorrect.':'Mobile number or password is incorrect.') :friendly(e));}finally{setLoginLoading(false);}};
 const handleForgotPassword=async e=>{e.preventDefault();setAuthError('');if(!['appowner','schooladmin'].includes(selectedLoginRole)){setAuthError('Please contact your School Office / App Owner for password help.');return;}const resetEmail=email.trim().toLowerCase();if(!resetEmail||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail)){setAuthError('Please enter your registered Gmail ID.');return;}setLoginLoading(true);try{await sendPasswordResetEmail(auth,resetEmail);setAuthError('Password reset link sent to your registered email. Please check your inbox and spam folder.');}catch(e){setAuthError(e?.code==='auth/user-not-found'?'No account was found with this email address. Please check that it is the Gmail ID registered for this account.':e?.code==='auth/invalid-email'?'Please enter a valid Gmail ID.':friendly(e));}finally{setLoginLoading(false);}};
 const handleRegister=async e=>{
  e.preventDefault();setAuthError('');setLoginLoading(true);registrationInProgress.current=true;
  let created=null;
  let createdSchoolId=null;
  try{
   if(reg.password.length<6)throw new Error('Password must contain at least 6 characters.');
   if(!isValidIndianMobile(reg.phone))throw new Error('Enter a valid 10-digit School Admin mobile number.');
   const cleanEmail=reg.email.trim().toLowerCase();
   if(!/^\S+@\S+\.\S+$/.test(cleanEmail))throw new Error('Enter a valid School Admin Gmail ID. This will be your login ID.');
   const loginEmail=cleanEmail;
   const cred=await createUserWithEmailAndPassword(auth,loginEmail,reg.password);created=cred.user;
   const schoolRef=await addDoc(collection(db,'schools'),{name:reg.schoolName.trim(),code:reg.schoolCode.trim().toUpperCase(),city:reg.address.trim(),phone:normalizeParentPhone(reg.phone),adminPhone:normalizeParentPhone(reg.phone),contactEmail:cleanEmail,adminName:reg.adminName.trim(),ownerUid:cred.user.uid,status:'Pending',createdAt:serverTimestamp()});
   createdSchoolId=schoolRef.id;
   const profileData={role:'schooladmin',schoolId:schoolRef.id,schoolName:reg.schoolName.trim(),email:loginEmail,contactEmail:cleanEmail,phone:normalizeParentPhone(reg.phone),displayName:reg.adminName.trim(),createdAt:serverTimestamp()};
   await setDoc(doc(db,'users',cred.user.uid),profileData);
   await signOut(auth);
   setEmail(reg.phone);setPassword('');setReg({schoolName:'',schoolCode:'',address:'',adminName:'',email:'',phone:'',password:''});
   setShowRegister(false);
   setAuthError('Registration submitted successfully. After App Owner approval, log in using your Gmail ID and password.');
  }catch(e){
   let message=e?.code==='auth/email-already-in-use'?'This Gmail ID already has a School Admin Login. Use Login or contact the App Owner.':friendly(e);
   if(created&&!createdSchoolId){
    try{await deleteParentAuthUser(created);}catch(cleanupError){console.error('School Admin Auth cleanup failed:',cleanupError);message+=' The incomplete Firebase login could not be cleared; contact the App Owner before retrying.';}
   }else if(created&&createdSchoolId){
    message+=' The school registration record was created. Do not register again; after App Owner approval, sign in with the same mobile number and password so the account profile can be recovered.';
   }
   setAuthError(message);
   if(created){try{await signOut(auth);}catch(_){}}
  }finally{registrationInProgress.current=false;setChecking(false);setLoginLoading(false);}
 };
 const handleTeacherRegister=async e=>{
  e.preventDefault();setAuthError('');setLoginLoading(true);registrationInProgress.current=true;
  let created=null;
  try{
   const cleanEmail=email.trim().toLowerCase();
   if(!cleanEmail||password.length<6)throw new Error('Enter your teacher email and a password of at least 6 characters.');
   const cred=await createUserWithEmailAndPassword(auth,cleanEmail,password);created=cred.user;
   await sendEmailVerification(cred.user);
   await signOut(auth);
   setPassword('');setShowTeacherRegister(false);
   setAuthError('Verification email sent. Verify your email, then log in here. Your School Admin must first add the same email to your teacher record.');
  }catch(e){setAuthError(friendly(e));if(created){try{await signOut(auth);}catch(_){}}}
  finally{registrationInProgress.current=false;setChecking(false);setLoginLoading(false);}
 };
 const logout=async()=>{await signOut(auth);setUser(null);setProfile(null);setStudents([]);setStudentsLoading(false);setStudentError('');setPermissionDoc(null);setPermissionDocLoading(false);setPassword('');setActive('Dashboard');};
 useEffect(()=>{
  if(!user?.uid || !profile?.schoolId || !['teacher','parent','student'].includes(profile?.role)){
   setPermissionDoc(null);setPermissionDocLoading(false);return;
  }
  setPermissionDocLoading(true);
  const ref=doc(db,'schoolPermissions',profile.schoolId);
  const stop=onSnapshot(ref,snap=>{setPermissionDoc(snap.exists()?snap.data():{});setPermissionDocLoading(false);},err=>{
   console.warn('Permission settings could not be refreshed:',err);
   setPermissionDoc({__loadError:true});setPermissionDocLoading(false);
  });
  return()=>stop();
 },[user?.uid,profile?.schoolId,profile?.role]);
 useEffect(()=>{
  if(profile?.role!=='parent'||!user?.uid||!profile?.schoolId){setLinkedChildrenCount(null);return;}
  const q=query(collection(db,'students'),where('schoolId','==',profile.schoolId),where('parentUid','==',user.uid));
  const stop=onSnapshot(q,snap=>setLinkedChildrenCount(snap.size),err=>{
   console.warn('Linked children count could not be loaded:',err);
   setLinkedChildrenCount(null);
  });
  return()=>stop();
 },[profile?.role,profile?.schoolId,user?.uid]);
 const isSuper=profile?.role==='superadmin';
 const isTeacher=profile?.role==='teacher';
 const teacherPermissions={}; // Permissions are centrally managed in schoolPermissions only.
 useEffect(()=>{if(profile?.role!=='teacher'||!profile?.teacherId||!user?.uid)return;const stop=onSnapshot(doc(db,'teachers',profile.teacherId),snap=>{if(!snap.exists())return;const td=snap.data();if(td.teacherAuthUid!==user.uid)return;setProfile(current=>current?.role==='teacher'?({...current,...td,role:'teacher',teacherId:profile.teacherId,schoolId:td.schoolId}):current);},err=>console.warn('Teacher permissions refresh failed:',err));return()=>stop();},[profile?.role,profile?.teacherId,user?.uid]);
 // Resolve individual teacher permissions by Auth UID first, then by the linked
 // teacher record ID. This handles older duplicate user records safely.
 const findTeacherPermissionRecord=(records)=>{
  if(!records||typeof records!=='object')return null;
  const hasUsableRecord=record=>!!record&&(!!record.permissions||Array.isArray(record.classAccess));
  const current=permissionDoc?.users&&typeof permissionDoc.users==='object'?permissionDoc.users:{};
  const direct=[user?.uid?current[user.uid]:null].find(hasUsableRecord);
  if(direct)return direct;
  return Object.values(current).find(record=>hasUsableRecord(record)&&(
   (profile?.teacherId&&record.teacherId===profile.teacherId)||
   (user?.uid&&(record.authUid===user.uid||record.uid===user.uid))
  ))||null;
 };
 const teacherUserRecord=findTeacherPermissionRecord(getPermissionUsers(permissionDoc));
 const teacherUserPermission=teacherUserRecord?.permissions||{};
 const teacherRolePermission=permissionDoc?.roles?.teacher||permissionDoc?.rolePermissions?.teacher||permissionDoc?.roles?.Teacher||permissionDoc?.rolePermissions?.Teacher||{};
 const teacherClassOverride=teacherUserRecord?.classAccess;
 const teacherCanAction=(moduleName,action,className='')=>{if(!isTeacher)return true;const p=teacherPermissions;const key=`${moduleName}: ${action}`;const userEntry=teacherUserPermission?.[moduleName];const roleEntry=teacherRolePermission?.[moduleName];let allowed;if(userEntry&&Object.prototype.hasOwnProperty.call(userEntry,action))allowed=userEntry[action]===true;else if(roleEntry&&Object.prototype.hasOwnProperty.call(roleEntry,action))allowed=roleEntry[action]===true;else allowed=action==='View'&&['Dashboard','Students','Attendance','Results & Report Cards','Homework','Timetable','Teacher Attendance','Subjects & Syllabus','Student Performance & Progress','Admission'].includes(moduleName);const assigned=Array.isArray(profile?.classes)?profile.classes:[];const configured=Array.isArray(teacherClassOverride)?teacherClassOverride:assigned;const classAccess=assigned.filter(c=>configured.some(value=>normalizeClassKey(value)===normalizeClassKey(c)));return allowed&&(!className||classAccess.includes(className));};
 const teacherAllowedClasses=(()=>{const assigned=Array.isArray(profile?.classes)?profile.classes:[];const configured=Array.isArray(teacherClassOverride)?teacherClassOverride:assigned;return assigned.filter(c=>configured.some(value=>normalizeClassKey(value)===normalizeClassKey(c)));})();
 const teacherFinancePermissions=(()=>{const out={...teacherPermissions,classAccess:teacherAllowedClasses};const actions=['View','Add','Edit','Delete','Approve','Publish','Copy','Print','PDF','Export','Page Setup'];['Fee Status','Fee Collection','Fee Structure','Fee Dues','Fee Defaulter Management','Student Ledger','Fee Receipts','Discount & Scholarship','Expenses','Financial Reports'].forEach(moduleName=>{actions.forEach(action=>{out[`${moduleName}: ${action}`]=teacherCanAction(moduleName,action);});});['View','Call','Add','Delete'].forEach(action=>{out[`Parent Communication & Call Remarks: ${action}`]=teacherCanAction('Parent Communication & Call Remarks',action);});return out;})();
 const isAppOwner=isSuper&&user?.uid===APP_OWNER_UID;
 const canViewModule=(moduleName)=>isTeacher?teacherCanAction(moduleName,'View'):canAccessModule({role:profile?.role,moduleName,permissionDoc,uid:user?.uid,legacyTeacherPermissions:teacherPermissions});
 const mySchool=schools.find(s=>s.id===profile?.schoolId);
 useEffect(()=>{
  if(!permissionDocLoading && ['teacher','parent','student'].includes(profile?.role) && active!=='Dashboard' && !canViewModule(active)) setActive('Dashboard');
 },[permissionDocLoading,permissionDoc,profile?.role,active]);
 const isPending=profile?.role==='schooladmin'&&mySchool?.status!=='Active';
 const openSchoolProfile=()=>{setProfileEdit({name:mySchool?.name||profile?.schoolName||'',city:mySchool?.city||'',phone:mySchool?.phone||'',adminName:mySchool?.adminName||profile?.displayName||''});setActive('School Profile');};
 const submitProfileUpdate=async e=>{
  e.preventDefault();if(!mySchool||!user)return;
  if(myProfileRequests.some(r=>r.status==='Pending')){setAuthError('A profile update request is already pending.');return;}
  const proposed={name:profileEdit.name.trim(),city:profileEdit.city.trim(),phone:profileEdit.phone.trim(),adminName:profileEdit.adminName.trim()};
  if(!proposed.name||!proposed.city||!proposed.phone||!proposed.adminName){setAuthError('Please fill all profile fields.');return;}
  setProfileRequestBusy(true);setAuthError('');
  try{await addDoc(collection(db,'schoolProfileUpdateRequests'),{schoolId:mySchool.id,schoolName:mySchool.name||'',ownerUid:user.uid,requestedBy:user.uid,previous:{name:mySchool.name||'',city:mySchool.city||'',phone:mySchool.phone||'',adminName:mySchool.adminName||''},proposed,status:'Pending',createdAt:serverTimestamp()});setAuthError('Profile update request submitted. Please wait for Super Admin approval.');}
  catch(err){setAuthError(friendly(err));}finally{setProfileRequestBusy(false);}
 };
 const decideProfileRequest=async(r,decision)=>{
  setProfileRequestBusy(true);setAuthError('');
  try{const batch=writeBatch(db);if(decision==='Approved'){batch.update(doc(db,'schools',r.schoolId),{...r.proposed,updatedAt:serverTimestamp()});batch.update(doc(db,'users',r.ownerUid),{schoolName:r.proposed.name,displayName:r.proposed.adminName,updatedAt:serverTimestamp()});}batch.update(doc(db,'schoolProfileUpdateRequests',r.id),{status:decision,reviewedAt:serverTimestamp(),reviewedBy:user.uid});await batch.commit();}
  catch(err){setAuthError(friendly(err));}finally{setProfileRequestBusy(false);}
 };
 const isParent=profile?.role==='parent';
  const visible=useMemo(()=>{const source=isParent?[{title:'Parent',icon:'👨‍👩‍👧',items:[['Dashboard','🏠'],['Parent Portal','👨‍👩‍👧'],['Homework','📖'],['Admit Cards','🎫']]}]:groups;return source.map(g=>({...g,items:g.items.filter(([n])=>(!isTeacher||teacherCanAction(n,'View'))&&n.toLowerCase().includes(queryText.toLowerCase())&&canViewModule(n))})).filter(g=>g.items.length);},[queryText,isTeacher,teacherPermissions,isParent,permissionDoc,permissionDocLoading,profile?.role,user?.uid]);
 const addSchool=async e=>{
  e.preventDefault();
  try{await addDoc(collection(db,'schools'),{name:schoolForm.name.trim(),code:schoolForm.code.trim().toUpperCase(),city:schoolForm.city.trim(),status:'Active',createdAt:serverTimestamp()});setSchoolForm({name:'',code:'',city:''});setShowAddSchool(false);}
  catch(e){setAuthError(friendly(e));}
 };
 const importStudentsFromCsv=async()=>{
  if(isTeacher||!profile||!['superadmin','schooladmin'].includes(profile.role)){setStudentImportError('Only App Owner or School Admin can import students.');return;}
  const targetSchool=isSuper?school:profile.schoolId;if(!targetSchool||targetSchool==='All Schools'){setStudentImportError('Please select one school first.');return;}
  if(!studentImportRows.length){setStudentImportError('Please choose a valid CSV file first.');return;}
  const schoolInfo=schools.find(x=>x.id===targetSchool);if(!schoolInfo){setStudentImportError('Selected school could not be verified.');return;}
  setStudentImportBusy(true);setStudentImportError('');
  try{
   // Do not compare names globally or within the selected school: identical names/classes are valid records.
   // Every import receives its own batch ID so only that batch can later be removed.
   const batchId=`${targetSchool}-${user.uid}-${Date.now()}`;
   for(let i=0;i<studentImportRows.length;i+=400){const batch=writeBatch(db);studentImportRows.slice(i,i+400).forEach(item=>{const ref=doc(collection(db,'students'));batch.set(ref,{name:item.name.trim(),className:item.className.trim(),fatherName:item.fatherName||'',motherName:item.motherName||'',address:item.address||'',schoolId:targetSchool,schoolName:schoolInfo.name||profile.schoolName||'',schoolCode:schoolInfo.code||'',status:'Active',section:'',admissionNo:'',penNumber:'',academicYear:'2026-27',admissionType:studentImportType,admissionFee:0,renewalFee:0,examFee:0,monthlySchoolFee:0,transportOpted:'No',monthlyVanFee:0,otherFeeAmount:0,feeConfig:{academicYear:'2026-27',admissionType:studentImportType,admissionFee:0,renewalFee:0,examFee:0,monthlySchoolFee:0,transportOpted:false,monthlyVanFee:0,otherFeeAmount:0},importSource:'csv-student-import',importBatchId:batchId,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});});await batch.commit();}
   setShowStudentImport(false);setStudentImportRows([]);setStudentImportFile('');setStudentImportError('');alert(`${studentImportRows.length} students imported into ${schoolInfo.name}. Identical names and classes are allowed. You can remove this import batch later.`);
  }catch(err){console.error('Student CSV import failed:',err);setStudentImportError(err?.message||'Import failed. Please check permissions and try again.');}
  finally{setStudentImportBusy(false);}
 };
 const removeImportedStudents=async()=>{
  if(isTeacher||!profile||!['superadmin','schooladmin'].includes(profile.role)){alert('Only App Owner or School Admin can remove imported students.');return;}
  const targetSchool=isSuper?school:profile?.schoolId;if(!targetSchool||targetSchool==='All Schools')return;
  const imported=students.filter(x=>x.schoolId===targetSchool&&x.importSource==='csv-student-import'&&x.importBatchId);
  const batches=[...new Map(imported.map(x=>[x.importBatchId,{id:x.importBatchId,count:imported.filter(y=>y.importBatchId===x.importBatchId).length,createdAt:x.createdAt}])).values()];
  if(!batches.length){alert('No removable CSV import batches found in this school.');return;}
  const choices=batches.map((b,i)=>`${i+1}. ${b.count} students — ${b.id}`).join('\n');
  const answer=window.prompt(`Choose the import batch to remove by number. Only this batch in the selected school will be deleted:\n${choices}`,'1');
  if(answer===null)return;const index=Number(answer)-1;if(!Number.isInteger(index)||index<0||index>=batches.length){alert('Invalid batch number. Nothing was removed.');return;}
  const selected=batches[index];
  if(!window.confirm(`Permanently remove only ${selected.count} students from this import batch in this school? Other batches, manually added students and other schools will not be affected.`))return;
  try{for(let i=0;i<selected.count;i+=400){const batch=writeBatch(db);imported.filter(st=>st.importBatchId===selected.id).slice(i,i+400).forEach(st=>batch.delete(doc(db,'students',st.id)));await batch.commit();}alert(`${selected.count} students from the selected import batch were removed.`);}catch(err){alert(err?.message||'Could not remove selected import batch.');}
 };
 const openNewStudent=()=>{if(isTeacher&&!teacherAllowedClasses.length){setStudentError('School Admin ne aapko koi Class Access assign nahi kiya hai.');return;}if(isTeacher&&!teacherCanAction('Admission','Add')){setStudentError('School Admin ne aapko Admission Add permission nahi di hai.');return;}if(isSuper&&school==='All Schools'){setStudentError('Select one school before adding a student.');return;}setEditingStudent(null);setAdmissionFormStep(1);setAadhaarVisibility({student:false,father:false,mother:false});setStudentForm({...blankStudent,admissionNo:'SMP-'+Date.now().toString().slice(-6)});setStudentPhotoFile(null);setStudentPhotoPreview('');setAadhaarFrontFile(null);setAadhaarBackFile(null);setShowStudentForm(true);};
 const openEditStudent=async s=>{if(isTeacher&&!teacherCanAction('Admission','Edit',s.className)){setStudentError('Aapko is class mein Admission Edit permission nahi di gayi hai.');return;}if(isSuper&&school!==s.schoolId){setStudentError('This student does not belong to the selected school.');return;}try{const fresh=await getDoc(doc(db,'students',s.id));if(!fresh.exists()){setStudentError('Student record not found in Firestore. Please refresh the Students list.');return;}const latest={id:fresh.id,...fresh.data()};if(latest.schoolId!==s.schoolId){setStudentError('Student school mismatch. Record was not opened.');return;}setEditingStudent(s.id);setAdmissionFormStep(1);setAadhaarVisibility({student:false,father:false,mother:false});setStudentForm({...blankStudent,...latest,academicYear:latest.academicYear||latest.feeConfig?.academicYear||blankStudent.academicYear,admissionType:latest.admissionType||latest.feeConfig?.admissionType||blankStudent.admissionType,admissionFee:latest.admissionFee??latest.feeConfig?.admissionFee??blankStudent.admissionFee,renewalFee:latest.renewalFee??latest.feeConfig?.renewalFee??blankStudent.renewalFee,admissionFeeStatus:latest.admissionFeeStatus||latest.feeConfig?.admissionFeeStatus||blankStudent.admissionFeeStatus,examFee:latest.examFee??latest.feeConfig?.examFee??blankStudent.examFee,examFeeStatus:latest.examFeeStatus||latest.feeConfig?.examFeeStatus||blankStudent.examFeeStatus,monthlySchoolFee:latest.monthlySchoolFee??latest.feeConfig?.monthlySchoolFee??blankStudent.monthlySchoolFee,transportOpted:latest.transportOpted!==undefined?latest.transportOpted:(latest.feeConfig?.transportOpted?'Yes':'No'),vanRoute:latest.vanRoute||latest.feeConfig?.vanRoute||'',vanStartDate:latest.vanStartDate||latest.feeConfig?.vanStartDate||'',monthlyVanFee:latest.monthlyVanFee??latest.feeConfig?.monthlyVanFee??blankStudent.monthlyVanFee,otherFeeName:latest.otherFeeName||latest.feeConfig?.otherFeeName||'',otherFeeAmount:latest.otherFeeAmount??latest.feeConfig?.otherFeeAmount??blankStudent.otherFeeAmount});setStudentPhotoFile(null);setStudentPhotoPreview('');try{const photoSnap=await getDoc(doc(db,'studentPhotos',s.id));if(photoSnap.exists())setStudentPhotoPreview(photoSnap.data().photoDataUrl||'');}catch(photoErr){console.warn('Could not load student photo preview:',photoErr);}setAadhaarFrontFile(null);setAadhaarBackFile(null);setStudentError('');setShowStudentForm(true);}catch(err){console.error('Could not load latest student record for editing:',err);setStudentError('Student details could not be loaded from Firestore: '+friendly(err));}};
 const saveStudent=async (e,markComplete=true,parentLinkUid=null)=>{
  e.preventDefault();
  const existingRecord=editingStudent?students.find(x=>x.id===editingStudent):null;
  const effectiveClass=String(studentForm.className||existingRecord?.className||'').trim();
  if(isTeacher&&!teacherCanAction('Admission',editingStudent?'Edit':'Add',effectiveClass||undefined)){setStudentError(`Aapko Admission ${editingStudent?'Edit':'Add'} permission nahi di gayi hai.`);return;}
  const effectiveName=String(studentForm.name||existingRecord?.name||'').trim();
  if(!effectiveName){setStudentError('Student Name likhkar Save karein.');return;}
  const requiredForCompletion=(Array.isArray(admissionRequiredFields)?admissionRequiredFields:DEFAULT_ADMISSION_REQUIRED_FIELDS);
  const completionCandidate={...(existingRecord||{}),...studentForm};
  if(studentPhotoFile)completionCandidate.studentPhotoUploaded=true;
  const missing=requiredForCompletion.filter(key=>!isAdmissionCompletionFieldFilled(completionCandidate,key));
  // Save is always allowed with partial information. Only the configured required fields determine completion.
  const admissionIsComplete=missing.length===0;
 const configuredClass=admissionClassRows.find(c=>c.className===studentForm.className);
 if(effectiveClass&&configuredClass&&Array.isArray(configuredClass.sections)&&configuredClass.sections.length>0&&studentForm.section&&!configuredClass.sections.includes(studentForm.section)&&(!existingRecord||studentForm.className!==existingRecord.className||studentForm.section!==existingRecord.section)){
  setStudentError('Please select a valid Section for the selected Class.');return;
 }

  if(studentForm.parentLoginPassword&&normalizeParentPhone(studentForm.phone).length<12){setStudentError('Enter a valid Parent Mobile Number before creating or resetting Parent Login.');return;}
  if(studentPhotoFile&&(studentPhotoFile.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(studentPhotoFile.type))){setStudentError('Student photo must be JPG, PNG or WEBP and no larger than 5 MB.');return;}
  if((aadhaarFrontFile||aadhaarBackFile)&&isTeacher){setStudentError('Only School Admin can upload Aadhaar card documents.');return;}
  if([aadhaarFrontFile,aadhaarBackFile].filter(Boolean).some(file=>file.size>8*1024*1024||!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type))){setStudentError('Aadhaar card files must be JPG, PNG, WEBP or PDF and no larger than 8 MB each.');return;}
  setSavingStudent(true);setStudentError('');
  if(isSuper&&school==='All Schools'){setStudentError('Please select one school from the top menu before adding or editing a student.');setSavingStudent(false);return;}
  const targetSchool=isSuper?school:profile.schoolId;
  if(!targetSchool){setStudentError('A valid school must be selected before saving.');setSavingStudent(false);return;}
  const schoolInfo=schools.find(s=>s.id===targetSchool);
  // Check the authoritative school record before writing. New school registrations
  // remain Pending until App Owner approval; Firestore correctly blocks their writes.
  if(!isSuper){
   try{
    const schoolSnap=await getDoc(doc(db,'schools',targetSchool));
    if(!schoolSnap.exists()){
     setStudentError('This school record was not found in Firestore. Contact the App Owner to verify the School Admin account link. No student data was changed.');
     setSavingStudent(false);return;
    }
    const liveSchoolStatus=String(schoolSnap.data().status||'').trim().toLowerCase();
    if(liveSchoolStatus!=='active'){
     setStudentError(`Student saving is currently blocked because this school is "${schoolSnap.data().status||'Status not set'}". The App Owner must approve/restore this school to Active from the App Owner panel. No student data was changed. No separate Firebase setup is needed for each school.`);
     setSavingStudent(false);return;
    }
   }catch(checkError){
    console.error('School status pre-check failed:',checkError);
    setStudentError('Could not verify this school\'s approval status. Please ask the App Owner to check the school account and its schoolId. No student data was changed.');
    setSavingStudent(false);return;
   }
  }
  // Confirm reuse of an existing Parent account before creating a sibling record.
  if(!editingStudent&&!parentLinkUid&&studentForm.parentLoginPassword){
   const candidatePhone=normalizeParentPhone(studentForm.phone);
   if(candidatePhone.length>=12){
    try{
     const existingParentSnap=await getDocs(query(collection(db,'users'),where('schoolId','==',targetSchool),where('phone','==',candidatePhone)));
     const existingParentDocs=existingParentSnap.docs.filter(d=>d.data()?.role==='parent');
     if(existingParentDocs.length>1){setStudentError('More than one Parent profile uses this mobile number in this school. Please contact support; no student was added.');setSavingStudent(false);return;}
     if(existingParentDocs.length===1){
      const parentDoc=existingParentDocs[0];
      const existingChildren=await getDocs(query(collection(db,'students'),where('schoolId','==',targetSchool),where('parentUid','==',parentDoc.id)));
      setParentLinkPrompt({stage:1,parentUid:parentDoc.id,parentName:parentDoc.data()?.displayName||'Existing Parent',phone:candidatePhone,children:existingChildren.docs.map(d=>({id:d.id,...d.data()})),markComplete});
      setSavingStudent(false);return;
     }
    }catch(parentLookupError){console.error('Existing Parent lookup failed:',parentLookupError);setStudentError('Could not verify this Parent mobile number. No student was added. Please retry or contact the School Admin.');setSavingStudent(false);return;}
   }
  }
  let confirmedParentData=null;
  if(parentLinkUid){
   try{
    const confirmedParentSnap=await getDoc(doc(db,'users',parentLinkUid));
    if(!confirmedParentSnap.exists()||confirmedParentSnap.data()?.role!=='parent'||confirmedParentSnap.data()?.schoolId!==targetSchool||normalizeParentPhone(confirmedParentSnap.data()?.phone)!==normalizeParentPhone(studentForm.phone)){
     setStudentError('The selected Parent Account could not be verified for this school and mobile number. No student was added. Please start the linking process again.');setSavingStudent(false);return;
    }
    confirmedParentData=confirmedParentSnap.data();
   }catch(verifyParentError){console.error('Confirmed Parent verification failed:',verifyParentError);setStudentError('Could not verify the selected Parent Account. No student was added. Please retry.');setSavingStudent(false);return;}
  }
  const parentLoginPassword=studentForm.parentLoginPassword;
  const studentFields={...studentForm};
  // Firestore document ID is already held separately in editingStudent.
  // Never copy the UI-only `id` property into the student document payload.
  delete studentFields.parentLoginPassword;
  delete studentFields.id;
  const previousFeeConfig=existingRecord?.feeConfig||{};
  const nextFeeConfig={...previousFeeConfig,academicYear:studentForm.academicYear||previousFeeConfig.academicYear||'2026-27',admissionType:studentForm.admissionType||previousFeeConfig.admissionType||'New Admission',admissionFee:Number((studentForm.admissionType==='Renewal'?studentForm.renewalFee:studentForm.admissionFee)??(studentForm.admissionType==='Renewal'?previousFeeConfig.renewalFee:previousFeeConfig.admissionFee))||0,admissionFeeType:studentForm.admissionType==='Renewal'?'Renewal Fee':'Admission Fee',admissionFeeStatus:studentForm.admissionFeeStatus||previousFeeConfig.admissionFeeStatus||'Pending',examFee:Number(String(studentForm.examFee??'').trim()!==''?studentForm.examFee:previousFeeConfig.examFee)||0,examFeeStatus:studentForm.examFeeStatus||previousFeeConfig.examFeeStatus||'Pending',monthlySchoolFee:Number(String(studentForm.monthlySchoolFee??'').trim()!==''?studentForm.monthlySchoolFee:previousFeeConfig.monthlySchoolFee)||0,transportOpted:studentForm.transportOpted==='Yes'||(!studentForm.transportOpted&&Boolean(previousFeeConfig.transportOpted)),vanRoute:studentForm.vanRoute||previousFeeConfig.vanRoute||'',vanStartDate:studentForm.vanStartDate||previousFeeConfig.vanStartDate||'',monthlyVanFee:Number(String(studentForm.monthlyVanFee??'').trim()!==''?studentForm.monthlyVanFee:previousFeeConfig.monthlyVanFee)||0,otherFeeName:studentForm.otherFeeName||previousFeeConfig.otherFeeName||'',otherFeeAmount:Number(String(studentForm.otherFeeAmount??'').trim()!==''?studentForm.otherFeeAmount:previousFeeConfig.otherFeeAmount)||0};
  const payload={...studentFields,name:effectiveName,className:effectiveClass,admissionNo:String(studentForm.admissionNo||existingRecord?.admissionNo||'').trim(),penNumber:String(studentForm.penNumber||existingRecord?.penNumber||'').trim(),admissionFormStatus:admissionIsComplete?'Complete':'Incomplete',status:existingRecord?.status||'Active',admissionSnapshot:existingRecord?.admissionSnapshot||{name:effectiveName,admissionNo:studentForm.admissionNo||'',admissionDate:studentForm.admissionDate||'',fatherName:studentForm.fatherName||'',motherName:studentForm.motherName||'',className:effectiveClass,section:studentForm.section||'',academicYear:studentForm.academicYear||'2026-27'},feeConfig:nextFeeConfig,schoolId:targetSchool,schoolName:schoolInfo?.name||profile.schoolName||'',schoolCode:schoolInfo?.code||'',...(parentLinkUid?{parentUid:parentLinkUid,parentPhone:normalizeParentPhone(studentForm.phone),parentEmail:confirmedParentData?.email||parentAuthEmail(normalizeParentPhone(studentForm.phone)),parentLoginStatus:'Active',parentLinkedAt:serverTimestamp()}:{}),updatedAt:serverTimestamp()};
  let savedStudentId=editingStudent;
  let studentRecordSaved=false;
  try{
   if(editingStudent)await updateDoc(doc(db,'students',editingStudent),payload);
   else {const createdStudent=await addDoc(collection(db,'students'),{...payload,createdAt:serverTimestamp()});savedStudentId=createdStudent.id;}
   studentRecordSaved=true;
   setEditingStudent(savedStudentId);
   // Student photos use Firestore (Spark/free plan) instead of Cloud Storage.
   // Aadhaar documents retain their existing restricted Storage workflow.
   if(studentPhotoFile){
    const photoDataUrl=await compressStudentPhoto(studentPhotoFile);
    await setDoc(doc(db,'studentPhotos',savedStudentId),{schoolId:targetSchool,studentId:savedStudentId,className:studentForm.className,photoDataUrl,updatedAt:serverTimestamp()});
    await updateDoc(doc(db,'students',savedStudentId),{studentPhotoUploaded:true,updatedAt:serverTimestamp()});
   }
   const fileUpdates={};
   const uploadStudentFile=async(file,kind)=>{
    if(!file)return;
    const path=`student-records/${targetSchool}/${savedStudentId}/${kind}/current`;
    await uploadBytes(storageRef(storage,path),file,{contentType:file.type||'application/octet-stream',customMetadata:{schoolId:targetSchool,studentId:savedStudentId,documentType:kind}});
    fileUpdates[kind==='aadhaar-front'?'aadhaarFrontPath':'aadhaarBackPath']=path;
   };
   if(aadhaarFrontFile)await uploadStudentFile(aadhaarFrontFile,'aadhaar-front');
   if(aadhaarBackFile)await uploadStudentFile(aadhaarBackFile,'aadhaar-back');
   if(Object.keys(fileUpdates).length)await updateDoc(doc(db,'students',savedStudentId),{...fileUpdates,updatedAt:serverTimestamp()});
   setStudentPhotoFile(null);setStudentPhotoPreview('');setAadhaarFrontFile(null);setAadhaarBackFile(null);
   // Parent accounts are shared by siblings in the same school. First look
   // for an existing Parent profile by normalized mobile number and schoolId.
   // Reuse its UID instead of attempting to create a duplicate Firebase Auth user.
   const existingStudent=editingStudent?students.find(x=>x.id===editingStudent):null;
   const phone=normalizeParentPhone(studentForm.phone||existingStudent?.parentPhone);
   if((parentLoginPassword||parentLinkUid)&&phone.length>=12){
    if(existingStudent?.parentUid){
     const linkedPhone=normalizeParentPhone(existingStudent.parentPhone||existingStudent.phone);
     if(linkedPhone&&linkedPhone!==phone){
      throw new Error('This student is already linked to another Parent Login. Do not change the Parent mobile here; contact the School Admin to verify the existing account.');
     }
     // This student already belongs to the matching Parent account. Do not
     // create/reset credentials from the School Admin panel.
    }else{
     const matchingParents=await getDocs(query(
      collection(db,'users'),
      where('schoolId','==',targetSchool),
      where('phone','==',phone)
     ));
     const matchingParentDocs=matchingParents.docs.filter(parentDoc=>parentDoc.data()?.role==='parent');
     if(matchingParentDocs.length>1){
      throw new Error('More than one Parent profile uses this mobile number in this school. Please contact support; no Parent account was changed.');
     }
     if(matchingParentDocs.length===1){
      const parentDoc=matchingParentDocs[0];
      const parentData=parentDoc.data();
      await updateDoc(doc(db,'students',savedStudentId),{
       parentUid:parentDoc.id,parentPhone:phone,
       parentEmail:parentData.email||parentAuthEmail(phone),
       parentLoginStatus:'Active',parentLinkedAt:serverTimestamp()
      });
     }else if(parentLoginPassword){
      const parentEmail=parentAuthEmail(phone);
      const secondaryApp=initializeApp(firebaseAppInstance.options,`parent-create-${Date.now()}`);
      const secondaryAuth=getAuth(secondaryApp);
      let parentCredential=null;
      try{
       parentCredential=await createParentAuthUser(secondaryAuth,parentEmail,parentLoginPassword);
       const parentUid=parentCredential.user.uid;
       await setDoc(doc(db,'users',parentUid),{
        role:'parent',schoolId:targetSchool,schoolName:schoolInfo?.name||profile.schoolName||'',
        phone,displayName:'Parent',email:parentEmail,createdAt:serverTimestamp(),updatedAt:serverTimestamp()
       });
       await updateDoc(doc(db,'students',savedStudentId),{
        parentUid,parentPhone:phone,parentEmail,parentLoginStatus:'Active',parentLinkedAt:serverTimestamp()
       });
      }catch(parentCreateError){
       if(parentCredential?.user){try{await deleteParentAuthUser(parentCredential.user);}catch(cleanupError){console.error('Parent Auth cleanup failed',cleanupError);}}
       if(parentCreateError?.code==='auth/email-already-in-use'){
        throw new Error('This Parent mobile already has a Firebase login, but no matching Parent profile was found in this school. For security, it was not linked across schools. Ask the App Owner to verify the existing account.');
       }
       throw parentCreateError;
      }finally{
       try{await signOutParentAuth(secondaryAuth);}catch(_){}
       try{await deleteApp(secondaryApp);}catch(_){}
      }
     }
     // If no account exists and no password was entered, save the student
     // without a Parent login; the School Admin can create one later.
    }
   }else if(parentLoginPassword){
    throw new Error('Enter a valid Parent Mobile Number before creating Parent Login.');
   }
   setParentLinkPrompt(null);setShowStudentForm(false);setEditingStudent(null);setStudentForm(blankStudent);
  }catch(e){
   console.error('Student admission save / Parent Login operation failed:',e);
   if(studentRecordSaved){
    setStudentError('Student record was saved, but one or more uploads or Parent Login steps failed: '+friendly(e)+'. Reopen this student and retry the missing upload; existing student details remain saved.');
   }else{
    setStudentError('Student details could not be saved: '+friendly(e)+'. Check that the current School Admin profile and school status match the selected school, then publish the updated firestore.rules.');
   }
  }finally{setSavingStudent(false);}
 };
 const removeStudent=async s=>{setStudentError('Permanent deletion is disabled to protect admission, attendance, fee and result history. Use Transfer Out / School Leaving instead.');};
 const openTransferStudent=s=>{setTransferStudent(s);setTransferForm({leavingDate:new Date().toISOString().slice(0,10),reason:'',newSchoolName:'',newSchoolAddress:'',remarks:''});};
 const confirmStudentTransfer=async e=>{e.preventDefault();if(!transferStudent||!transferForm.reason.trim()||!transferForm.leavingDate)return; if(isTeacher||isParent){setStudentError('Only the School Admin can transfer a student out.');return;} if(isSuper&&school!==transferStudent.schoolId){setStudentError('Select the student’s school before transferring.');return;} setTransferBusy(true);setStudentError('');try{const transferRef=doc(collection(db,'studentTransferRecords'));const studentRef=doc(db,'students',transferStudent.id);const transferData={schoolId:transferStudent.schoolId,studentId:transferStudent.id,studentName:transferStudent.name||'',admissionNo:transferStudent.admissionNo||'',className:transferStudent.className||'',section:transferStudent.section||'',leavingDate:transferForm.leavingDate,reason:transferForm.reason.trim(),newSchoolName:transferForm.newSchoolName.trim(),newSchoolAddress:transferForm.newSchoolAddress.trim(),remarks:transferForm.remarks.trim(),status:'Transferred',createdBy:user.uid,createdAt:serverTimestamp(),admissionSnapshot:transferStudent.admissionSnapshot||{name:transferStudent.name||'',admissionNo:transferStudent.admissionNo||'',admissionDate:transferStudent.admissionDate||'',className:transferStudent.className||'',section:transferStudent.section||'',academicYear:transferStudent.academicYear||''}};const batch=writeBatch(db);batch.set(transferRef,transferData);batch.update(studentRef,{status:'Transferred',transferStatus:'Transferred',leavingDate:transferForm.leavingDate,leavingReason:transferForm.reason.trim(),newSchoolName:transferForm.newSchoolName.trim(),newSchoolAddress:transferForm.newSchoolAddress.trim(),transferRecordId:transferRef.id,updatedAt:serverTimestamp()});await batch.commit();setTransferStudent(null);setStudentStatusFilter('Transferred');}catch(err){setStudentError('Transfer failed: '+friendly(err));}finally{setTransferBusy(false);}};
 const approveSchool=async s=>{try{await updateDoc(doc(db,'schools',s.id),{status:'Active',approvedAt:serverTimestamp(),updatedAt:serverTimestamp()});}catch(e){setAuthError(friendly(e));}};
 const holdSchool=async s=>{setSchoolAction({school:s,action:'hold'});setTypedSchoolName('');};
 const restoreSchool=async s=>{setSchoolAction({school:s,action:'restore'});setTypedSchoolName('');};
 const archiveSchool=async s=>{setSchoolAction({school:s,action:'archive'});setTypedSchoolName('');};
 const confirmSchoolAction=async e=>{
  e.preventDefault();if(!schoolAction)return;
  const {school:s,action}=schoolAction;
  if(typedSchoolName.trim()!==s.name){alert('School name does not match. No changes made.');return;}
  setSchoolActionBusy(true);
  try{
   if(s.legacy){
    if(action==='hold'||action==='restore'||action==='archive'){
     const ref=await addDoc(collection(db,'schools'),{name:s.name,code:s.code,city:s.city||'',status:action==='hold'?'On Hold':action==='archive'?'Archived':'Active',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),migratedFromLegacy:true});
     setSchools(prev=>prev.map(x=>x.id===s.id?{...x,convertedTo:ref.id}:x));
    }
   }else{
    const status=action==='hold'?'On Hold':action==='archive'?'Archived':'Active';
    await updateDoc(doc(db,'schools',s.id),{status,updatedAt:serverTimestamp(),...(action==='archive'?{archivedAt:serverTimestamp()}:{}),...(action==='restore'?{restoredAt:serverTimestamp()}:{})});
   }
   setSchoolAction(null);setTypedSchoolName('');
  }catch(err){setAuthError(friendly(err));}
  finally{setSchoolActionBusy(false);}
 };
 const shareStudent=(s,kind)=>{
  const msg=`Student Details\nName: ${s.name||''}\nAdmission No: ${s.admissionNo||''}\nPEN Number: ${s.penNumber||'—'}\nFather: ${s.fatherName||''}\nClass: ${s.className||''} ${s.section||''}\nSchool: ${s.schoolName||''}\nPhone: ${s.phone||''}`;
  const phone=(s.whatsapp||s.phone||'').replace(/\D/g,'');
  if(kind==='whatsapp')window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`,'_blank','noopener,noreferrer');
  else if(kind==='sms')window.location.href=`sms:${phone}?body=${encodeURIComponent(msg)}`;
  else{const w=window.open('','_blank');if(!w){alert('Allow pop-ups, then try again.');return;}const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));w.document.write(`<html><head><title>Student Details</title><style>body{font-family:Arial;padding:28px}h2{color:#1d4ed8}p{border-bottom:1px solid #ddd;padding:8px 0}</style></head><body><h2>School Manager Pro</h2><h3>Student Details</h3>${[['Name',s.name],['Admission No',s.admissionNo],['PEN Number',s.penNumber],['Father Name',s.fatherName],['Mother Name',s.motherName],['Class',`${s.className||''} ${s.section||''}`],['DOB',s.dob],['Gender',s.gender],['Phone',s.phone],['Address',s.address],['School',s.schoolName]].map(([k,v])=>`<p><b>${k}:</b> ${esc(v||'—')}</p>`).join('')}<script>window.onload=()=>window.print()<\/script></body></html>`);w.document.close();}
 };
 const studentText=s=>`Student Admission Form\nName: ${s.name||''}\nAdmission No: ${s.admissionNo||''}\nPEN: ${s.penNumber||'—'}\nFather: ${s.fatherName||'—'}\nMother: ${s.motherName||'—'}\nClass: ${s.className||''} ${s.section||''}\nDOB: ${s.dob||'—'}\nMobile: ${s.phone||'—'}\nAddress: ${s.address||'—'}\nAcademic Year: ${s.feeConfig?.academicYear||s.academicYear||'—'}\nAdmission Type: ${s.feeConfig?.admissionType||s.admissionType||'—'}\nAdmission/Renewal Fee: ₹${s.feeConfig?.admissionFee??s.admissionFee??0} (${s.feeConfig?.admissionFeeStatus||s.admissionFeeStatus||'Pending'})\nAnnual Exam Fee: ₹${s.feeConfig?.examFee??s.examFee??0} (${s.feeConfig?.examFeeStatus||s.examFeeStatus||'Pending'})\nMonthly School Fee: ₹${s.feeConfig?.monthlySchoolFee??s.monthlySchoolFee??0}\nTransport: ${s.feeConfig?.transportOpted?'Yes':'No'} ${s.feeConfig?.vanRoute||''}\nVan Start Date: ${s.feeConfig?.vanStartDate||'—'}\nMonthly Van Fee: ₹${s.feeConfig?.monthlyVanFee??0}\nOther Fee: ${s.feeConfig?.otherFeeName||'—'} ₹${s.feeConfig?.otherFeeAmount??0}\nSchool: ${s.schoolName||''}`;
 const studentActions=async(s,action)=>{const msg=studentText(s);if(action==='view'){setViewStudent(s);return;}if(action==='copy'){try{await navigator.clipboard.writeText(msg);alert('Student form copied.');}catch(_){alert('Copy is not supported on this device.');}return;}if(action==='share'){if(navigator.share){try{await navigator.share({title:'Student Admission Form',text:msg});}catch(_){}}else{try{await navigator.clipboard.writeText(msg);alert('Sharing unavailable. Details copied; paste in WhatsApp.');}catch(_){alert('Sharing is not supported.');}}return;}const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const rows=msg.split('\n').slice(1).map(line=>{const i=line.indexOf(':');return `<p><b>${esc(line.slice(0,i))}:</b> ${esc(line.slice(i+1).trim())}</p>`}).join('');const w=window.open('','_blank');if(!w){alert('Allow pop-ups to print or save as PDF.');return;}w.document.write(`<html><head><title>Student Admission Form</title><style>body{font-family:Arial;padding:28px}h2{color:#1d4ed8}p{border-bottom:1px solid #ddd;padding:7px 0}</style></head><body><h2>${esc(s.schoolName||'School Manager Pro')}</h2><h3>Student Admission Form</h3>${rows}<script>window.onload=()=>window.print()<\/script></body></html>`);w.document.close();};
 const isAdmissionCompletionFieldFilled=(student={},key)=>{
  if(key==='studentPhoto')return student.studentPhotoUploaded===true||Boolean(student.studentPhotoUrl||student.photoUrl||student.photoDataUrl);
  const value=student[key];
  return value!==undefined&&value!==null&&String(value).trim()!=='';
 };
 const getAdmissionCompletionStats=(student={})=>{
  const required=Array.isArray(admissionRequiredFields)?admissionRequiredFields:DEFAULT_ADMISSION_REQUIRED_FIELDS;
  const validRequired=required.filter(key=>ADMISSION_COMPLETION_FIELD_GROUPS.some(group=>group.fields.some(([,fieldKey])=>fieldKey===key)));
  const total=validRequired.length;
  const filled=validRequired.filter(key=>isAdmissionCompletionFieldFilled(student,key)).length;
  const percent=total?Math.round((filled/total)*100):100;
  return {filled,total,percent,status:percent===100?'Complete':'Incomplete'};
 };
 const hasRequiredAdmissionDetails=(student={})=>getAdmissionCompletionStats(student).percent===100;
 const getAdmissionFormStatus=(student={})=>getAdmissionCompletionStats(student).status;
 const saveAdmissionCompletionSettings=async()=>{
  const targetSchool=completionSettingsSchoolId;
  if(!targetSchool){setCompletionSettingsMessage('Select one school before saving these settings.');return;}
  if(!['schooladmin','superadmin'].includes(profile?.role)){setCompletionSettingsMessage('Only School Admin can change required fields.');return;}
  if(!admissionRequiredFields.length){setCompletionSettingsMessage('Select at least one required field.');return;}
  setSavingCompletionSettings(true);setCompletionSettingsMessage('');
  try{
   await setDoc(doc(db,'schoolAdmissionCompletionSettings',targetSchool),{schoolId:targetSchool,requiredFields:admissionRequiredFields,updatedBy:user?.uid||'',updatedAt:serverTimestamp()},{merge:true});
   setCompletionSettingsMessage('Required fields saved. Student percentages will update automatically.');
  }catch(error){
   console.error('Admission completion settings save failed:',error);
   setCompletionSettingsMessage('Could not save settings: '+friendly(error));
  }finally{setSavingCompletionSettings(false);}
 };
 const admissionDownloadParts=[
  {id:1,title:'Part 1 – Student Details',fields:[['Student Name','name'],['Date of Birth','dob'],['Gender','gender'],['Class','className'],['Student Aadhaar Number','studentAadhaar'],['Student WhatsApp Number','whatsapp']]},
  {id:2,title:'Part 2 – Father & Mother Details',fields:[['Father Name','fatherName'],['Father Aadhaar Number','fatherAadhaar'],['Father Mobile Number (Parent Login ID)','phone'],['Mother Name','motherName'],['Mother Aadhaar Number','motherAadhaar'],['Father Occupation','fatherOccupation'],['Mother Occupation','motherOccupation']]},
  {id:3,title:'Part 3 – Address',fields:[['Full Address','address'],['Village / Mohalla','village'],['Post Office','postOffice'],['District','district'],['State','state'],['PIN Code','pinCode']]},
  {id:4,title:'Part 4 – School Records',fields:[['Admission Number','admissionNo'],['PEN Number','penNumber'],['Admission Date','admissionDate'],['Academic Session','academicYear'],['Section','section'],['Roll Number','rollNumber'],['Previous School','previousSchool'],['Previous Class','previousClass'],['Birth Certificate','birthCertificate'],['Transfer Certificate','transferCertificate']]},
  {id:5,title:'Part 5 – Fee Structure',fields:[['Admission Type','admissionType'],['Admission Fee','admissionFee'],['Renewal Fee','renewalFee'],['Admission Fee Status','admissionFeeStatus'],['Monthly School Fee','monthlySchoolFee'],['Transport Required','transportOpted'],['Van Route','vanRoute'],['Monthly Van Fee','monthlyVanFee'],['Other Fee Name','otherFeeName'],['Other Fee Amount','otherFeeAmount'],['Annual Exam Fee','examFee'],['Exam Fee Status','examFeeStatus']]}
 ];
 const studentDownloadRecords=students.filter(st=>{
  if(downloadStatus==='Complete'&&getAdmissionFormStatus(st)!=='Complete')return false;
  if(downloadStatus==='Incomplete'&&getAdmissionFormStatus(st)!=='Incomplete')return false;
  if(downloadStatus==='Active'&&(st.status||'Active')!=='Active')return false;
  if(downloadStatus==='Transferred'&&st.status!=='Transferred')return false;
  return true;
 }).sort((a,b)=>compareClasses(a.className,b.className)||String(a.name||'').localeCompare(String(b.name||''),undefined,{numeric:true,sensitivity:'base'}));
 const downloadClasses=[...new Set(studentDownloadRecords.map(st=>st.className).filter(Boolean))].sort(compareClasses);
 const selectedDownloadRecords=downloadScope==='single'?studentDownloadRecords.filter(st=>st.id===downloadStudentId):downloadScope==='class'?studentDownloadRecords.filter(st=>st.className===downloadClass):studentDownloadRecords;
 const makeStudentPdf=(records,parts,filename,includeClassHeading=false)=>{
  const pdf=new jsPDF({orientation:'p',unit:'mm',format:'a4'});const pageW=pdf.internal.pageSize.getWidth(),pageH=pdf.internal.pageSize.getHeight();let y=18;
  const schoolTitle=isSuper?(schools.find(x=>x.id===school)?.name||'School Manager Pro'):(profile?.schoolName||mySchool?.name||'School Manager Pro');
  const addLine=(label,value)=>{const text=`${label}: ${value===undefined||value===null||value===''?'—':String(value)}`;const lines=pdf.splitTextToSize(text,pageW-28);if(y+lines.length*6>pageH-15){pdf.addPage();y=18;}pdf.text(lines,14,y);y+=lines.length*6;};
  pdf.setFont('helvetica','bold');pdf.setFontSize(15);pdf.text(schoolTitle,14,y);y+=8;pdf.setFontSize(12);pdf.text('Student Records',14,y);y+=7;pdf.setFont('helvetica','normal');pdf.setFontSize(9);pdf.text(`Generated: ${new Date().toLocaleDateString('en-IN')}  |  Total students: ${records.length}`,14,y);y+=8;
  records.forEach((st,index)=>{
   if(y>pageH-35){pdf.addPage();y=18;}
   if(index>0){y+=4;if(y>pageH-30){pdf.addPage();y=18;}}
   pdf.setFont('helvetica','bold');pdf.setFontSize(11);pdf.text(`${index+1}. ${st.name||'Unnamed Student'}  |  ${getClassLabel(st.className)} ${st.section||''}`,14,y);y+=7;
   pdf.setFont('helvetica','normal');pdf.setFontSize(9);
   parts.forEach(partId=>{
    const part=admissionDownloadParts.find(x=>x.id===partId);if(!part)return;
    if(y>pageH-20){pdf.addPage();y=18;}
    pdf.setFont('helvetica','bold');pdf.text(part.title,14,y);y+=6;pdf.setFont('helvetica','normal');
    part.fields.forEach(([label,key])=>{
     let value=st[key];
     if(key==='admissionFee'&&st.feeConfig)value=st.feeConfig.admissionFee;
     if(key==='renewalFee'&&st.feeConfig&&st.admissionType==='Renewal')value=st.feeConfig.admissionFee;
     if(key==='monthlySchoolFee'&&st.feeConfig)value=st.feeConfig.monthlySchoolFee??value;
     if(key==='monthlyVanFee'&&st.feeConfig)value=st.feeConfig.monthlyVanFee??value;
     if(key==='examFee'&&st.feeConfig)value=st.feeConfig.examFee??value;
     if(key==='admissionFeeStatus'&&st.feeConfig)value=st.feeConfig.admissionFeeStatus??value;
     if(key==='examFeeStatus'&&st.feeConfig)value=st.feeConfig.examFeeStatus??value;
     addLine(label,value);
    });
    y+=2;
   });
   addLine('Admission Form Status',getAdmissionFormStatus(st).toUpperCase());y+=5;
  });
  pdf.save(filename);
 };
 const downloadStudentRecords=()=>{
  if(!['schooladmin','superadmin'].includes(profile?.role)){alert('Only School Admin can download student records.');return;}
  if(isSuper&&(!school||school==='All Schools')){alert('Please select one school first.');return;}
  if(!downloadParts.length){alert('Please select at least one part.');return;}
  if(!selectedDownloadRecords.length){alert('No student records found for this selection.');return;}
  setDownloadingStudents(true);
  try{
   const parts=[...downloadParts].sort();
   if(downloadFormat==='parts'){
    selectedDownloadRecords.forEach((st,index)=>parts.forEach(partId=>makeStudentPdf([st],[partId],`${String(st.name||'Student').replace(/[^a-z0-9-_]/gi,'_')}_Part-${partId}.pdf`)));
   }else if(downloadFormat==='classes'){
    const groups=[...new Set(selectedDownloadRecords.map(st=>st.className||'Other'))].sort(compareClasses);
    groups.forEach(className=>{const rows=selectedDownloadRecords.filter(st=>(st.className||'Other')===className);makeStudentPdf(rows,parts,`${String(className).replace(/[^a-z0-9-_]/gi,'_')}_Student_Records.pdf`);});
   }else makeStudentPdf(selectedDownloadRecords,parts,downloadScope==='single'?`${selectedDownloadRecords[0].name||'Student'}_Record.pdf`:downloadScope==='class'?`${downloadClass}_All_Students.pdf`:'Complete_School_Student_Records.pdf');
   setShowStudentDownload(false);
  }catch(err){console.error('Student records PDF failed:',err);alert('PDF could not be generated. Please try again.');}
  finally{setDownloadingStudents(false);}
 };


 const runDataTransfer=async()=>{
  const targetSchool=isSuper?school:profile?.schoolId;
  if(!targetSchool||targetSchool==='All Schools'){setDataTransferMessage('App Owner: please select one school first.');return;}
  if(!['schooladmin','superadmin'].includes(profile?.role)){setDataTransferMessage('Only authorized School Admin or App Owner can use this option.');return;}
  if(!dataTransferTypes.length){setDataTransferMessage('Please select at least one record type.');return;}
  setDataTransferBusy(true);setDataTransferMessage('');
  try{
   const allRows=[];
   for(const type of dataTransferTypes){
    let rows=[];
    if(type==='students'){
     rows=students.filter(x=>x.schoolId===targetSchool&&(dataTransferYear==='All Years'||String(x.academicYear||x.feeConfig?.academicYear||'2026-27')===dataTransferYear)&&(dataTransferClass==='All Classes'||x.className===dataTransferClass));
    }else{
     const col=type==='fees'?'feePayments':'examMarks';
     const snap=await getDocs(query(collection(db,col),where('schoolId','==',targetSchool)));
     rows=snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>(dataTransferYear==='All Years'||String(type==='results'?(x.session||x.academicYear||''):(x.academicYear||''))===dataTransferYear)&&(dataTransferClass==='All Classes'||x.className===dataTransferClass));
    }
    rows.forEach(record=>allRows.push({recordType:type,...record}));
   }
   if(!allRows.length){setDataTransferMessage('Is selection ke liye koi record nahi mila.');return;}
   const typeLabel=dataTransferTypes.length===3?'all_records':dataTransferTypes.join('_');
   const safeName=`${typeLabel}_${dataTransferYear.replace(/[^a-z0-9-]/gi,'_')}`;
   if(dataTransferFormat==='json'){
    const grouped={};dataTransferTypes.forEach(type=>grouped[type]=allRows.filter(r=>r.recordType===type).map(({recordType,...record})=>record));
    const blob=new Blob([JSON.stringify({backupType:dataTransferTypes,schoolId:targetSchool,academicYear:dataTransferYear,className:dataTransferClass,exportedAt:new Date().toISOString(),records:grouped},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${safeName}.json`;a.click();URL.revokeObjectURL(url);
   }else{
    const keys=[...new Set(allRows.flatMap(x=>Object.keys(x)).filter(k=>k!=='photoUrl'&&k!=='aadhaarFrontUrl'&&k!=='aadhaarBackUrl'))];
    const esc=v=>{if(v&&typeof v==='object'){if(typeof v.toDate==='function')v=v.toDate().toISOString();else v=JSON.stringify(v);}return '"'+String(v??'').replace(/"/g,'""')+'"';};
    const csv=[keys.map(esc).join(','),...allRows.map(r=>keys.map(k=>esc(r[k])).join(','))].join('\\r\\n');
    const blob=new Blob(['\\uFEFF'+csv],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${safeName}.csv`;a.click();URL.revokeObjectURL(url);
   }
   setDataTransferMessage(`${allRows.length} records exported successfully.`);
  }catch(e){console.error('Data export failed',e);setDataTransferMessage(e?.message||'Export failed. Check access and try again.');}
  finally{setDataTransferBusy(false);}
 };
 const filteredStudents=students.filter(s=>(studentStatusFilter==='All'||(studentStatusFilter==='Draft'?getAdmissionFormStatus(s)==='Incomplete':studentStatusFilter==='Active'?(s.status||'Active')==='Active':s.status===studentStatusFilter))&&`${s.name||''} ${s.admissionNo||''} ${s.penNumber||''} ${s.fatherName||''} ${s.phone||''} ${s.aadhaarLast4||''}`.toLowerCase().includes(studentSearch.toLowerCase())&&(studentClassFilter==='All Classes'||s.className===studentClassFilter)).sort((a,b)=>compareClasses(a.className,b.className)||String(a.name||'').localeCompare(String(b.name||''),undefined,{numeric:true,sensitivity:'base'}));
 const activeAcademicSession=academicSessions.find(x=>x.status==='Active')||[...academicSessions].sort((a,b)=>String(b.startDate||'').localeCompare(String(a.startDate||'')))[0]||null;
 const admissionClassRows=schoolClassSetup.filter(c=>activeAcademicSession&&c.sessionId===activeAcademicSession.id&&(c.status||'Active')==='Active').sort(compareClasses);
 const admissionClassNames=getClassOptionsWithLegacy(isTeacher?[...teacherAllowedClasses,studentForm.className].filter(Boolean):[...CLASS_LIST,...admissionClassRows.map(c=>c.className),studentForm.className]).map(c=>c.value);
 const selectedAdmissionClass=admissionClassRows.find(c=>c.className===studentForm.className);
 const admissionSectionOptions=Array.isArray(selectedAdmissionClass?.sections)?selectedAdmissionClass.sections:[];
 const classes=getClassOptionsWithLegacy([...CLASS_LIST,...students.map(s=>s.className).filter(Boolean)]).map(c=>c.value);
 const activeStudents=students.filter(s=>(s.status||'Active')==='Active'&&!s.passedOut);
 if(checking)return <div className="auth-page"><div className="auth-card auth-checking"><h2>School Manager Pro</h2><p>Checking account...</p></div></div>;
 if(!user)return <div className="auth-page"><form className="auth-card" onSubmit={showTeacherRegister?handleTeacherRegister:showRegister?handleRegister:forgotMode?handleForgotPassword:handleLogin}>
  <div className="auth-school-brand"><img src="/ips-school-logo.jpg" alt="Iqra Public School logo"/><div><h1>Iqra Public School</h1><p>ENGLISH MEDIUM</p><small>Gadayipur, Mauaima, Prayagraj</small></div></div>
  <div className="auth-product-title"><h2>School Manager Pro</h2><p>{showTeacherRegister?'Teacher First-Time Registration':showRegister?'Register Your School':forgotMode?'Reset Your Password':'Complete School Management System'}</p></div>
  {!showRegister&&!showTeacherRegister&&!forgotMode&&<>
   <div className="auth-role-heading"><span></span><b>Login As</b><span></span></div>
   <div className="auth-role-grid">
    {[['appowner','👑','App Owner'],['schooladmin','🎓','School Admin'],['teacher','🧑‍🏫','Teacher'],['parent','👨‍👩‍👧','Parent']].map(([value,icon,label])=><button key={value} type="button" className={'auth-role-option '+(selectedLoginRole===value?'active':'')} onClick={()=>{selectedLoginRoleRef.current=value;setSelectedLoginRole(value);setAuthError('');}} aria-pressed={selectedLoginRole===value}><span>{icon}</span><b>{label}</b>{selectedLoginRole===value&&<i>✓</i>}</button>)}
   </div>
   <div className="auth-role-hint">Select your role and sign in using your registered credentials.</div>
  </>}
  {showTeacherRegister?<><p className="auth-help">Use the same email address your School Admin entered in your teacher record. Verify your email before logging in.</p><label className="auth-label">Teacher Email Address</label><input className="auth-input" type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="Enter email added by School Admin"/><label className="auth-label">Create Password</label><input className="auth-input" type="password" minLength={6} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters"/></>:showRegister? <>
   {Object.entries({schoolName:'School Name',schoolCode:'School Code',address:'School Address',adminName:'School Admin Name',phone:'School Admin Mobile Number',email:'School Admin Gmail ID (Login Email)',password:'Create Password'}).map(([k,l])=><label key={k} className="auth-label">{l}<input required className="auth-input" type={k==='email'?'email':k==='password'?'password':'text'} inputMode={k==='phone'?'numeric':k==='email'?'email':undefined} autoCapitalize={k==='email'?'none':undefined} value={reg[k]} onChange={e=>setReg({...reg,[k]:e.target.value})} minLength={k==='password'?6:undefined} placeholder={k==='phone'?'Enter 10-digit mobile number':k==='email'?'Enter Gmail ID for School Admin login':' '}/></label>)}
   <p className="auth-help">Registration will be sent to Super Admin for approval.</p>
  </>:<>
   <label className="auth-label">{selectedLoginRole==='appowner'?'App Owner Email Address':selectedLoginRole==='schooladmin'?'Registered School Admin Gmail ID':selectedLoginRole==='parent'?'Registered Parent Mobile Number':'Registered Teacher Mobile Number'}</label><input className="auth-input" type={selectedLoginRole==='appowner'||selectedLoginRole==='schooladmin'?'email':'tel'} inputMode={selectedLoginRole==='appowner'||selectedLoginRole==='schooladmin'?'email':'numeric'} autoCapitalize={selectedLoginRole==='schooladmin'||selectedLoginRole==='appowner'?'none':undefined} autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder={selectedLoginRole==='appowner'?'Enter App Owner email':selectedLoginRole==='schooladmin'?'Enter registered School Admin Gmail ID':'Enter registered 10-digit mobile number'}/>
   {!forgotMode&&<><label className="auth-label">Password</label><input className="auth-input" type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter password"/><div className="auth-login-options"><span>Use your registered account</span>{selectedLoginRole==='appowner'||selectedLoginRole==='schooladmin'?<button type="button" onClick={()=>{setForgotMode(true);setAuthError('');}}>Forgot Password?</button>:<span>Forgot password? Contact your School Office / App Owner.</span>}</div></>}
   {forgotMode&&<p className="auth-help">We will send a secure password reset link to the registered {selectedLoginRole==='schooladmin'?'School Admin':'App Owner'} Gmail ID above. Open that email to create a new password.</p>}
  </>}
  {authError&&<p className="auth-error">{authError}</p>}
  <button type="submit" disabled={loginLoading} className="auth-submit">{loginLoading?'Please wait...':showTeacherRegister?'Send Verification Email':showRegister?'Submit Registration':forgotMode?'Send Reset Link':'↪  Login'}</button>
  {forgotMode&&<button type="button" className="auth-text-link auth-back-link" onClick={()=>{setForgotMode(false);setAuthError('');}}>Back to Login</button>}
  {!forgotMode&&!showTeacherRegister&&!showRegister&&<div className="auth-register-row"><span>New User?</span><button type="button" onClick={()=>{setShowRegister(true);setAuthError('');}}>Register Your School</button></div>}
  {!showRegister&&!forgotMode&&<div className="auth-secondary-links">{showRegister&&<button type="button" onClick={()=>{setShowRegister(false);setAuthError('');}}>Already registered? Login</button>}</div>}
  {showRegister&&<div className="auth-secondary-links"><button type="button" onClick={()=>{setShowRegister(false);setAuthError('');}}>Already registered? Login</button></div>}
  <p className="auth-security-note">Secure sign-in • Firebase Authentication</p>
 </form></div>;
 if(isPending&&!isTeacher)return <div style={styles.center}><div style={styles.loginCard}><h2>⏳ Registration Pending</h2><p>Your school registration has been received. Super Admin approval is required before you can use the dashboard.</p><p><b>{profile?.schoolName||mySchool?.name}</b></p><button style={styles.loginButton} onClick={logout}>Logout</button></div></div>;

 return <div className="shell">
  <aside className={`sidebar ${mobileNavOpen ? "mobile-open" : ""}`}><div className="brand"><span>🏫</span><div>School Manager Pro<small>NEW • MULTI-SCHOOL</small></div></div>
   <div className="side-caption">MAIN WORKSPACE</div><button className={'nav '+(active==='Dashboard'?'selected':'')} onClick={()=>{setActive('Dashboard');setMobileNavOpen(false);}}>📊 Dashboard</button>
    {!isSuper&&!isTeacher&&<button className={'nav '+(active==='School Profile'?'selected':'')} onClick={()=>{openSchoolProfile();setMobileNavOpen(false);}}>🏫 School Profile</button>}
    {isSuper&&<button className={'nav '+(active==='Profile Update Requests'?'selected':'')} onClick={()=>{setActive('Profile Update Requests');setMobileNavOpen(false);}}>📝 Profile Update Requests {profileRequests.length?`(${profileRequests.length})`:''}</button>}
    {profile?.role==='schooladmin'&&<button className={'nav '+(active==='Roles & Permissions'?'selected':'')} onClick={()=>{setActive('Roles & Permissions');setMobileNavOpen(false);}}>🔐 Roles & Permissions</button>}
   {groups.filter(g=>isParent?g.title==='Parent':(isSuper||g.title!=='Super Admin')).map(g=><div className="side-group" key={g.title}><div className="side-caption">{g.icon} {g.title}</div>{g.items.filter(([n])=>(isSuper?true:isTeacher?teacherCanAction(n,'View'):!['Schools Management','School Admins','Roles & Permissions','Subscription & Plans','System Settings'].includes(n)) && canViewModule(n)).map(([n,ic])=><button key={n} className={'nav '+(active===(n==='Admission'?'Students':n)?'selected':'')} onClick={()=>{if(n==='Admission'){setStudentError('');setActive('Students');if(!isTeacher||teacherCanAction('Admission','Add'))openNewStudent();}else{setActive(n);}setMobileNavOpen(false);}}>{ic} {n}</button>)}</div>)}
  </aside>
  <main className="main"><header className="top"><button className="mobile-menu-toggle" type="button" onClick={()=>setMobileNavOpen(v=>!v)} aria-label="Toggle navigation">☰</button><div><b>{active}</b><small>{isSuper?'Super Admin':isTeacher?`${profile?.displayName||'Teacher'} · ${profile?.schoolName||''}`:mySchool?.name||profile?.schoolName||'School Admin'} · School Manager Pro</small></div><div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>{active!=='Dashboard'&&<><button className="secondary" type="button" onClick={goBack}>← Back</button><button className="secondary" type="button" onClick={()=>setActive('Dashboard')}>⌂ Dashboard</button></>}{isSuper&&<select value={school} onChange={e=>setSchool(e.target.value)}><option>All Schools</option>{schools.filter(s=>!s.legacy&&!['On Hold','Archived','Deleted'].includes(s.status)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}<button className="secondary" onClick={logout}>Logout</button></div></header>
   <div className="content">
    {active==='Roles & Permissions'&&profile?.role==='schooladmin' ? <RolePermissionsModule key={'role-permissions-'+(profile?.schoolId||'')} schoolId={profile?.schoolId||''} profile={profile} user={user} initialUserId={permissionFocusUid} onBack={()=>{setPermissionFocusUid('');goBack();}}/> : active==='Dashboard'?<>
      <section className="dash-welcome">
       <div className="dash-welcome-copy">
        <span className="eyebrow">{isSuper?'SUPER ADMIN WORKSPACE':isTeacher?'TEACHER WORKSPACE':isParent?'PARENT WORKSPACE':'SCHOOL ADMIN WORKSPACE'}</span>
        <h1>{isParent?'Welcome to your Parent Portal':isTeacher?`Welcome, ${profile?.displayName||'Teacher'}`:'Welcome to School Manager Pro'}</h1>
        <p>{isSuper?'Manage registered schools, users and platform activity from one place.':isTeacher?'Your classes, assigned subjects and daily teaching tools are ready here.':isParent?'Stay connected with your child’s attendance, homework and progress.':'Manage your school’s academics, students, staff and daily operations.'}</p>
        <div className="dash-tags"><span>📅 {academicSessions.find(s=>s.isActive||s.active)?.name||'Academic Session'}</span>{isSuper&&<span>🏫 Multi-School</span>}{!isSuper&&mySchool?.name&&<span>🏫 {mySchool.name}</span>}</div>
        {isSuper&&<button className="dash-cta" onClick={()=>setActive('Schools Management')}>View School Registrations <span>→</span></button>}
       </div><div className="dash-welcome-art">🏫</div>
      </section>
      <div className="dash-kpis">
       <div className="dash-kpi"><span className="kpi-icon blue">🏫</span><div><small>{isSuper?'Total Schools':isParent?'Linked Children':'Your School'}</small><strong>{isSuper?schools.filter(s=>!s.legacy&&!['Archived','Deleted'].includes(s.status)).length: isParent?(linkedChildrenCount===null?'—':linkedChildrenCount):profile?.schoolName||mySchool?.name||'Active'}</strong></div></div>
       <div className="dash-kpi"><span className="kpi-icon green">👨‍🎓</span><div><small>{isSuper?'Total Students':isParent?'Homework & Updates':'Total Students'}</small><strong>{isSuper?Object.values(schoolStudentCounts).reduce((a,b)=>a+b,0):isParent?'View Portal':studentsLoading?'Loading…':students.length}</strong></div></div>
       <div className="dash-kpi"><span className="kpi-icon orange">📚</span><div><small>Management Categories</small><strong>{visible.length}</strong></div></div>
       <div className="dash-kpi"><span className="kpi-icon purple">🧩</span><div><small>Available Modules</small><strong>{visible.reduce((n,g)=>n+g.items.length,0)}</strong></div></div>
      </div>
      {isSuper&&<section className="workspace dash-school-overview"><div className="section-head"><div><h2>School-wise Student Overview</h2><p>Student counts are calculated separately using each school's School ID.</p></div><span>{schoolCountsLoading?'Updating counts…':`Total: ${Object.values(schoolStudentCounts).reduce((a,b)=>a+b,0)} students`}</span></div><div className="table-wrap dash-school-table"><table><thead><tr><th>School</th><th>School ID</th><th>Status</th><th>Students</th><th>Action</th></tr></thead><tbody>{schools.filter(s=>!s.legacy&&!['Archived','Deleted'].includes(s.status)).map(s=><tr key={s.id}><td>{s.name}</td><td style={{fontSize:12}}>{s.id}</td><td>{s.status}</td><td><b>{schoolStudentCounts[s.id]??'—'}</b></td><td><button style={secondary} onClick={()=>{setSchool(s.id);setActive('Students');}}>Open School</button></td></tr>)}{!schools.some(s=>!s.legacy&&!['Archived','Deleted'].includes(s.status))&&<tr><td colSpan="5">No online schools found.</td></tr>}</tbody></table></div><div className="dash-school-cards">{schools.filter(s=>!s.legacy&&!['Archived','Deleted'].includes(s.status)).map(s=><article className="dash-school-card" key={s.id}><div className="dash-school-card-top"><div className="dash-school-card-icon">🏫</div><div className="dash-school-card-name"><h3>{s.name}</h3><span className="dash-school-id">School ID: {s.id}</span></div><span className="dash-school-status">{s.status||'Active'}</span></div><div className="dash-school-card-meta"><span>👥 Students: <b>{schoolStudentCounts[s.id]??'—'}</b></span></div><button className="dash-school-open" onClick={()=>{setSchool(s.id);setActive('Students');}}>Open School →</button></article>)}{!schools.some(s=>!s.legacy&&!['Archived','Deleted'].includes(s.status))&&<div className="pending">No online schools found.</div>}</div></section>}
      <div className="dash-module-heading"><div><h2>Management Modules</h2><p>Search and open the tools available to your account.</p></div><label className="dash-search"><span>⌕</span><input value={queryText} onChange={e=>setQueryText(e.target.value)} placeholder="Search students, fees, attendance, modules…"/></label></div>
      {visible.map((g,gi)=><section className="dash-category" key={g.title}><div className="dash-category-title"><span>{g.icon}</span><div><h3>{g.title}</h3><small>{g.items.length} modules available</small></div></div><div className="dash-module-grid">{g.items.filter(([n])=>(isSuper?true:isTeacher?teacherCanAction(n,'View'):isParent?['Parent Portal','Homework'].includes(n):!['Schools Management','School Admins','Roles & Permissions','Subscription & Plans','System Settings'].includes(n))).map(([n,ic])=><button className="dash-module" key={n} onClick={()=>{if(n==='Admission'){setStudentError('');setActive('Students');if(!isTeacher||teacherCanAction('Admission','Add'))openNewStudent();}else{setActive(n);}}}><span className="dash-module-icon">{ic}</span><span className="dash-module-text"><b>{n}</b><small>Open module <i>→</i></small></span></button>)}</div></section>)}
      {visible.length===0&&<div className="pending">No modules match your search. Try another keyword.</div>}
    </>:null}
    {active==='School Profile'&&!isSuper?<section className="workspace"><div className="section-head"><div><h2>School Profile</h2><p>Edit school details and send them to Super Admin for approval.</p></div></div>
      <form onSubmit={submitProfileUpdate} style={{maxWidth:650,display:'grid',gap:14}}>
       <label>School Name<input required style={inputStyle} value={profileEdit.name} onChange={e=>setProfileEdit(v=>({...v,name:e.target.value}))}/></label>
       <label>Address<input required style={inputStyle} value={profileEdit.city} onChange={e=>setProfileEdit(v=>({...v,city:e.target.value}))}/></label>
       <label>Mobile Number<input required style={inputStyle} value={profileEdit.phone} onChange={e=>setProfileEdit(v=>({...v,phone:e.target.value}))}/></label>
       <label>Owner / Admin Name<input required style={inputStyle} value={profileEdit.adminName} onChange={e=>setProfileEdit(v=>({...v,adminName:e.target.value}))}/></label>
       <button className="primary" type="submit" disabled={profileRequestBusy||myProfileRequests.some(r=>r.status==='Pending')}>{profileRequestBusy?'Submitting...':'Submit for Super Admin Approval'}</button>
      </form><div style={{marginTop:22}}><h3>My Profile Update Requests</h3>{myProfileRequests.length===0?<p>No requests submitted yet.</p>:myProfileRequests.map(r=><div className="pending" key={r.id} style={{marginBottom:10}}><b>{r.status}</b><p>Requested school name: {r.proposed?.name}</p></div>)}</div></section>:null}
     {active==='Profile Update Requests'&&isSuper?<section className="workspace"><div className="section-head"><div><h2>Profile Update Requests</h2><p>Approve or reject school profile changes.</p></div></div>
      {profileRequests.length===0?<div className="pending">No pending profile update requests.</div>:profileRequests.map(r=><div className="pending" key={r.id} style={{marginBottom:14}}><h3>{r.proposed?.name||r.schoolName}</h3><p><b>Address:</b> {r.proposed?.city}</p><p><b>Mobile:</b> {r.proposed?.phone}</p><p><b>Owner / Admin:</b> {r.proposed?.adminName}</p><p><b>Previous school name:</b> {r.previous?.name}</p><div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button className="primary" disabled={profileRequestBusy} onClick={()=>decideProfileRequest(r,'Approved')}>Approve</button><button style={danger} disabled={profileRequestBusy} onClick={()=>decideProfileRequest(r,'Rejected')}>Reject</button></div></div>)}</section>:null}
     {active==='Schools Management'&&isSuper?<section className="workspace schools-management-page">
      <div className="section-head schools-management-head"><div><h2>Schools Management</h2><p>Review registrations and control school access.</p></div><button style={primary} onClick={()=>setShowAddSchool(true)}>＋ Add School</button></div>
      <div className="schools-management-tools">
       <input style={inputStyle} value={schoolManagementSearch} onChange={e=>setSchoolManagementSearch(e.target.value)} placeholder="Search by school name, ID or admin..."/>
       <select style={inputStyle} value={schoolManagementStatus} onChange={e=>setSchoolManagementStatus(e.target.value)}><option value="All">All Status</option><option value="Active">Active</option><option value="Pending">Pending</option><option value="On Hold">On Hold</option><option value="Archived">Archived</option></select>
      </div>
      <div className="schools-management-stats">
       <div className="school-stat total"><b>{schools.filter(s=>!s.convertedTo).length}</b><span>Total Schools</span></div>
       <div className="school-stat active"><b>{schools.filter(s=>!s.convertedTo&&s.status==='Active').length}</b><span>Active</span></div>
       <div className="school-stat hold"><b>{schools.filter(s=>!s.convertedTo&&s.status==='On Hold').length}</b><span>On Hold</span></div>
       <div className="school-stat archived"><b>{schools.filter(s=>!s.convertedTo&&s.status==='Archived').length}</b><span>Archived</span></div>
      </div>
      <div className="schools-management-cards">{schools.filter(s=>!s.convertedTo).filter(s=>schoolManagementStatus==='All'||s.status===schoolManagementStatus).filter(s=>[s.name,s.code,s.adminName,s.city].some(v=>String(v||'').toLowerCase().includes(schoolManagementSearch.trim().toLowerCase()))).map(s=><article className="school-management-card" key={s.id}>
       <div className="school-management-icon">🏫</div>
       <div className="school-management-info"><h3>{s.name||'Unnamed School'}</h3><span className="school-management-code">School ID: {s.code||s.id}</span><div className="school-management-meta"><span>♙ Admin: {s.adminName||'—'}</span><span>⌖ Address: {s.city||'—'}</span></div></div>
       <span className={`school-management-status ${String(s.status||'').toLowerCase().replace(/\s+/g,'-')}`}>{s.status||'Unknown'}{s.legacy?' · Demo (not online yet)':''}</span>
       <div className="school-management-actions">
        {s.legacy?<button style={primary} onClick={()=>setSchoolAction({school:s,action:'restore'})}>Add to Online Schools</button>:null}
        {!s.legacy&&s.status==='Pending'&&<button style={primary} onClick={()=>approveSchool(s)}>Approve</button>}
        {isAppOwner&&!s.legacy&&s.status==='Active'&&<button style={secondary} onClick={()=>holdSchool(s)}>Put On Hold</button>}
        {isAppOwner&&!s.legacy&&s.status==='On Hold'&&<button style={primary} onClick={()=>restoreSchool(s)}>Restore Active</button>}
        {isAppOwner&&!s.legacy&&s.status!=='Archived'&&<button style={danger} onClick={()=>archiveSchool(s)}>Archive</button>}
        {isAppOwner&&!s.legacy&&s.status==='Archived'&&<button style={primary} onClick={()=>restoreSchool(s)}>Restore</button>}
       </div>
      </article>)}{schools.filter(s=>!s.convertedTo).filter(s=>schoolManagementStatus==='All'||s.status===schoolManagementStatus).filter(s=>[s.name,s.code,s.adminName,s.city].some(v=>String(v||'').toLowerCase().includes(schoolManagementSearch.trim().toLowerCase()))).length===0&&<div className="pending">No schools match your search.</div>}</div>
     </section>:null}
    {active==='Students'&&(!isTeacher?canViewModule('Students'):(teacherCanAction('Students','View')||teacherCanAction('Admission','View')))&&<section className="workspace"><div className="section-head"><div><h2>Students Management</h2><p>{isSuper?(school==='All Schools'?'Select one school to view its students.':'Showing records for '+(schools.find(s=>s.id===school)?.name||'selected school')):"Only your school's student records are shown."}</p></div>{(!isTeacher||teacherCanAction('Admission','Add'))&&(!isSuper||school!=='All Schools')&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{!isTeacher&&['schooladmin','superadmin'].includes(profile?.role)&&<button style={{...secondary,border:'1px solid #93c5fd',background:'#eff6ff',color:'#1d4ed8'}} onClick={()=>{setDataTransferTab('export');setDataTransferTypes(['students']);setDataTransferYear('2026-27');setDataTransferClass('All Classes');setDataTransferFormat('json');setDataTransferMessage('');setShowDataTransfer(true);}}>⇅ Export / Import Data</button>}{['schooladmin','superadmin'].includes(profile?.role)&&<button style={{...secondary,border:'1px solid #86efac',background:'#f0fdf4',color:'#166534'}} onClick={()=>setShowCompletionSettings(!showCompletionSettings)}>⚙ Completion Settings</button>}<button style={primary} onClick={openNewStudent}>＋ Add Student</button></div>}</div>{showCompletionSettings&&['schooladmin','superadmin'].includes(profile?.role)&&<div style={{background:'#f8fafc',border:'1px solid #cbd5e1',borderRadius:12,padding:14,margin:'12px 0'}}>
 <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 4px'}}>Admission Completion Settings</h3><p style={{margin:0,fontSize:12,color:'#64748b'}}>Select which fields are compulsory for 100% completion. Unchecked fields remain optional.</p></div><button type="button" style={secondary} onClick={()=>setShowCompletionSettings(false)}>Close</button></div>
 {ADMISSION_COMPLETION_FIELD_GROUPS.map(group=><div key={group.title} style={{marginTop:12}}><b style={{fontSize:13,color:'#1e40af'}}>{group.title}</b><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:7,marginTop:7}}>{group.fields.map(([label,key])=><label key={key} style={{display:'flex',alignItems:'center',gap:7,background:'#fff',padding:'8px 9px',border:'1px solid #e2e8f0',borderRadius:8,fontSize:12}}><input type="checkbox" checked={admissionRequiredFields.includes(key)} onChange={e=>setAdmissionRequiredFields(prev=>e.target.checked?[...new Set([...prev,key])]:prev.filter(x=>x!==key))}/>{label}</label>)}</div></div>)}
 <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginTop:14}}><button type="button" style={primary} disabled={savingCompletionSettings} onClick={saveAdmissionCompletionSettings}>{savingCompletionSettings?'Saving...':'Save Required Fields'}</button><span style={{fontSize:12,color:'#475569'}}>{admissionRequiredFields.length} required fields selected</span></div>{completionSettingsMessage&&<p style={{fontSize:12,color:completionSettingsMessage.startsWith('Could not')?'#b91c1c':'#166534',marginBottom:0}}>{completionSettingsMessage}</p>}
 </div>}{isSuper&&school==='All Schools'?<div className="pending"><b>Choose a school first</b><p>Student records from different schools are not combined here. Select a school from the top menu or use the School-wise Student Overview on the Dashboard.</p></div>:null}{isTeacher&&<p className="pending">Teacher access: only permitted actions are enabled for your assigned classes.</p>}{studentError&&<p style={{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8}}>{studentError}</p>}{!(isSuper&&school==='All Schools')&&<><div style={{display:'flex',gap:10,flexWrap:'wrap',margin:'15px 0'}}><input style={{...inputStyle,flex:'1 1 220px'}} value={studentSearch} onChange={e=>setStudentSearch(e.target.value)} placeholder="Search name, admission no, PEN, father, phone..."/><select style={{...inputStyle,flex:'0 1 160px'}} value={studentStatusFilter} onChange={e=>setStudentStatusFilter(e.target.value)}><option value="Active">Active Students</option><option value="Transferred">Transferred</option><option value="Inactive">Inactive</option><option value="Draft">Incomplete Admissions</option><option value="All">All Records</option></select><select style={{...inputStyle,flex:'0 1 180px'}} value={studentClassFilter} onChange={e=>setStudentClassFilter(e.target.value)}><option>All Classes</option>{(isTeacher?teacherAllowedClasses:classes).map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></div><div style={{fontSize:13,color:'#64748b',marginBottom:10}}>Total students: <b>{filteredStudents.length}</b> {studentsLoading?' · Loading...':''}</div><div className="table-wrap student-table-wrap"><table className="student-responsive-table"><thead><tr><th>S.No.</th><th>Name</th><th>Admission No.</th><th>PEN Number</th><th>Class</th><th>Father</th><th>Phone</th></tr></thead><tbody>{filteredStudents.map((s,index)=><tr key={s.id}><td data-label="S.No.">{index+1}</td><td data-label="Student"><div style={{display:'flex',alignItems:'center',gap:9,minWidth:0}}><StudentListAvatar studentId={s.id} photoUrl={s.studentPhotoUrl} name={s.name} onPhotoFound={()=>setStudents(prev=>prev.map(item=>item.id===s.id?{...item,studentPhotoUploaded:true}:item))}/><div style={{minWidth:0}}><div style={{fontWeight:700,overflowWrap:'anywhere'}}>{s.name}</div><div style={{marginTop:4}}><span style={{display:"inline-flex",alignItems:'center',gap:4,padding:"3px 8px",borderRadius:12,fontSize:10,fontWeight:800,background:getAdmissionCompletionStats(s).percent===100?"#dcfce7":"#fef3c7",color:getAdmissionCompletionStats(s).percent===100?"#166534":"#92400e"}}>{getAdmissionCompletionStats(s).percent}% · {getAdmissionCompletionStats(s).status.toUpperCase()}</span><div style={{height:4,background:'#e2e8f0',borderRadius:9,marginTop:5,maxWidth:125,overflow:'hidden'}}><div style={{height:'100%',width:`${getAdmissionCompletionStats(s).percent}%`,background:getAdmissionCompletionStats(s).percent===100?'#16a34a':'#d69e2e',borderRadius:9}}/></div></div></div><div className="student-inline-actions"><button style={secondary} onClick={()=>setViewStudent(s)}>View</button>{(!isTeacher||teacherCanAction('Admission','Edit',s.className))&&<button style={secondary} onClick={()=>openEditStudent(s)}>Edit</button>}{!isTeacher&&<>{profile?.role==='schooladmin'&&(s.status||'Active')==='Active'&&<button style={danger} onClick={()=>openTransferStudent(s)}>Transfer Out</button>}<button style={secondary} onClick={()=>shareStudent(s,'whatsapp')}>WhatsApp</button><button style={secondary} onClick={()=>shareStudent(s,'sms')}>SMS</button><button style={secondary} onClick={()=>shareStudent(s,'pdf')}>PDF / Print</button></>}</div></div></td><td data-label="Admission No.">{s.admissionNo||'—'}</td><td data-label="PEN Number">{s.penNumber||'—'}</td><td data-label="Class">{getClassLabel(s.className)} {s.section}</td><td data-label="Father">{s.fatherName||'—'}</td><td data-label="Phone">{s.phone||'—'}</td></tr>)}{!studentsLoading&&!filteredStudents.length&&<tr><td colSpan="7" style={{textAlign:'center',padding:25}}>No student records found.</td></tr>}</tbody></table></div></>}</section>}
    {active==='Attendance'&&canViewModule('Attendance')&&(!isTeacher||teacherCanAction('Attendance','View'))&&!isParent&&<AttendanceModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} students={activeStudents} studentsLoading={studentsLoading} isTeacher={isTeacher} assignedClasses={isTeacher?teacherAllowedClasses:[]} canAddAttendance={!isTeacher||teacherCanAction('Attendance','Add')} canEditAttendance={!isTeacher||teacherCanAction('Attendance','Edit')} onBack={goBack}/> }
    {active==='Timetable'&&canViewModule('Timetable')&&(!isTeacher||teacherCanAction('Timetable','View'))&&!isParent&&<TimetableModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} students={activeStudents} onBack={goBack}/> }
    {(active==='Parent Portal'||active==='Admit Cards')&&(canViewModule('Parent Portal')||canViewModule('Admit Cards'))&&<ParentPortal profile={profile} schoolId={profile?.schoolId} isAdmin={profile?.role==='schooladmin'||profile?.role==='superadmin'} students={activeStudents} permissionDoc={permissionDoc} uid={user?.uid} onBack={goBack}/> }
    {active==='Homework'&&canViewModule('Homework')&&<HomeworkModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} students={activeStudents} isTeacher={isTeacher} isParent={isParent} uid={user?.uid||auth.currentUser?.uid||''} onBack={goBack}/> }
    {active==='Classes & Sections'&&canViewModule('Classes & Sections')&&(!isTeacher||teacherCanAction('Classes & Sections','View'))&&<ClassesSectionsModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} isTeacher={isTeacher} students={activeStudents} onBack={goBack}/> }
    {active==='Teachers & Staff'&&canViewModule('Teachers & Staff')&&!isTeacher&&<TeachersModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} onBack={goBack} onOpenPermissions={(teacher)=>{setPermissionFocusUid(teacher?.teacherAuthUid||'');setActive('Roles & Permissions');}}/> }
    {active==='Teacher Attendance'&&canViewModule('Teacher Attendance')&&(!isTeacher||teacherCanAction('Teacher Attendance','View'))&&!isParent&&<TeacherAttendanceModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} isTeacher={isTeacher} onBack={goBack}/> }
    {active==='School Branding'&&!isTeacher&&!isParent&&canViewModule('School Branding')&&<SchoolBrandingModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} onBack={goBack}/> }
    {active==='ID Cards'&&!isTeacher&&!isParent&&canViewModule('ID Cards')&&<IDCardsModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} students={activeStudents} studentsLoading={studentsLoading} onBack={goBack}/> }
    {(active==='Examinations'||active==='Results & Report Cards')&&canViewModule(active)&&(!isTeacher||teacherCanAction(active,'View'))&&!isParent&&<ResultsReportCardsModule key={active} schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} students={students} isTeacher={isTeacher} onBack={goBack}/> }
    {active==='Student Performance & Progress'&&canViewModule('Student Performance & Progress')&&(!isTeacher||!!teacherPermissions['Student Performance & Progress'])&&!isParent&&(!isSuper||school!=='All Schools')&&<StudentPerformanceModule schoolId={isSuper?school:profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} students={activeStudents} isTeacher={isTeacher} onBack={goBack}/> }
    {active==='Subjects & Syllabus'&&canViewModule('Subjects & Syllabus')&&<SubjectsSyllabusModule schoolId={isSuper?(school==='All Schools'?'':school):profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):(profile?.schoolName||mySchool?.name||'')} profile={profile} isTeacher={isTeacher} canTeacherAction={teacherCanAction} onBack={goBack}/> }
    {groups.find(g=>g.title==='Finance Management')?.items.some(([name])=>name===active)&&(!isTeacher||teacherCanAction(active,'View'))&&<FinanceModule active={active} schoolId={isSuper?school:profile?.schoolId} schoolName={isSuper?(schools.find(s=>s.id===school)?.name||''):profile?.schoolName||mySchool?.name||''} students={students} profile={profile} userId={user?.uid} isTeacher={isTeacher} teacherPermissions={teacherFinancePermissions} onBack={goBack}/> }
    {!isParent&&active!=='Dashboard'&&active!=='Students'&&(!isTeacher||teacherCanAction(active,'View'))&&!groups.find(g=>g.title==='Finance Management')?.items.some(([name])=>name===active)&&!(active==='Schools Management'&&isSuper)&&!(active==='School Profile'&&!isSuper)&&!(active==='Profile Update Requests'&&isSuper)&&active!=='Teachers & Staff'&&active!=='Results & Report Cards'&&active!=='Classes & Sections'&&active!=='Subjects & Syllabus'&&active!=='Student Performance & Progress'&&active!=='Attendance'&&active!=='Examinations'&&active!=='Results & Report Cards'&&active!=='Homework'&&active!=='Roles & Permissions'&&active!=='School Branding'&&<section className="workspace"><div className="module-navigation"><button className="back" onClick={goBack}>← Back</button><button className="back dashboard-direct" onClick={()=>setActive('Dashboard')}>⌂ Dashboard</button></div><h2>{active}</h2><div className="pending"><b>MODULE FOUNDATION</b><p>This module is listed and will be connected in its development phase. Students and school registration are the current live modules.</p></div></section>}
   </div>
  </main>
  {schoolAction&&<div className="overlay"><form className="modal" onSubmit={confirmSchoolAction}><h2>{schoolAction.action==='hold'?'Block School':schoolAction.action==='archive'?'Archive School':'Unblock School'}</h2><p>To prevent accidental changes, type the exact school name to confirm:</p><p><b>{schoolAction.school.name}</b></p><input autoFocus required style={inputStyle} value={typedSchoolName} onChange={e=>setTypedSchoolName(e.target.value)} placeholder="Type school name exactly"/><p style={{fontSize:12,color:'#64748b'}}>This action is saved online in Firebase. Blocking stops the school from using the app while keeping its data. Unblocking restores access. No student, fee, receipt, or other school data is deleted. Permanent deletion is not enabled yet.</p><div className="actions"><button type="button" className="secondary" onClick={()=>setSchoolAction(null)}>Cancel</button><button className="primary" disabled={schoolActionBusy||typedSchoolName.trim()!==schoolAction.school.name}>{schoolActionBusy?'Saving...':'Confirm'}</button></div></form></div>}
  {showAddSchool&&<div className="overlay"><form className="modal" onSubmit={addSchool}><h2>Add New School</h2><label>School Name<input required value={schoolForm.name} onChange={e=>setSchoolForm({...schoolForm,name:e.target.value})}/></label><label>School Code<input required value={schoolForm.code} onChange={e=>setSchoolForm({...schoolForm,code:e.target.value.toUpperCase()})}/></label><label>City / Address<input value={schoolForm.city} onChange={e=>setSchoolForm({...schoolForm,city:e.target.value})}/></label><div className="actions"><button type="button" className="secondary" onClick={()=>setShowAddSchool(false)}>Cancel</button><button className="primary">Save School</button></div></form></div>}
  {showStudentImport&&<div className="overlay"><div className="modal" style={{maxWidth:650,maxHeight:'90vh',overflowY:'auto'}}><h2>Import Students from CSV</h2><p style={{fontSize:13,color:'#475569'}}>Selected school: <b>{isSuper?(schools.find(x=>x.id===school)?.name||'Select school'):profile?.schoolName}</b>. Only Student Name, Class, Father Name, Mother Name and Address are imported. Fee data and all other fields are ignored.</p><label style={labelStyle}>Student Fee Type<select style={inputStyle} value={studentImportType} onChange={e=>setStudentImportType(e.target.value)}><option value="Renewal">Renewal Student (Default)</option><option value="New Admission">New Admission</option></select></label><p style={{fontSize:12,color:"#64748b"}}>This selection applies to every student in this CSV import batch. You can choose Renewal or New Admission before importing.</p><input type="file" accept=".csv,text/csv" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;setStudentImportFile(file.name);setStudentImportError('');try{const parsed=parseStudentImportCsv(await file.text());setStudentImportRows(parsed);if(!parsed.length)setStudentImportError('No valid rows found. CSV must include Name and Class columns.');}catch(err){setStudentImportRows([]);setStudentImportError('Could not read this CSV file.');}}}/>{studentImportFile&&<p style={{fontSize:13}}>File: {studentImportFile}</p>}<div style={{margin:'12px 0',padding:12,background:'#f1f5f9',borderRadius:8}}>Valid students: <b>{studentImportRows.length}</b><p style={{fontSize:12,margin:'5px 0 0'}}>Preview (first 8): {studentImportRows.slice(0,8).map(x=>`${x.name} — ${x.className}`).join(' | ')||'No records yet'}</p></div>{studentImportError&&<p role="alert" style={{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8}}>{studentImportError}</p>}<div className="actions"><button type="button" style={secondary} onClick={()=>setShowStudentImport(false)} disabled={studentImportBusy}>Cancel</button><button type="button" style={primary} onClick={importStudentsFromCsv} disabled={studentImportBusy||!studentImportRows.length}>{studentImportBusy?'Importing…':`Import ${studentImportRows.length} Students`}</button></div></div></div>}
  {parentLinkPrompt&&<div className="overlay"><div className="modal" style={{maxWidth:520}}>{parentLinkPrompt.stage===1?<><h2>Existing Parent Found!</h2><p>This mobile number already has a Parent Login in this school.</p><p><b>Parent:</b> {parentLinkPrompt.parentName}</p><p><b>Mobile:</b> {parentLinkPrompt.phone}</p><p><b>Already linked child(ren):</b> {parentLinkPrompt.children.length?parentLinkPrompt.children.map(c=>`${c.name||'Student'} (${getClassLabel(c.className||'')})`).join(', '):'No student record found'}</p><p>Do you want to add this new student to the same Parent Account?</p><div className="actions"><button type="button" className="secondary" onClick={()=>setParentLinkPrompt(null)}>No, Cancel</button><button type="button" className="primary" onClick={()=>setParentLinkPrompt(v=>({...v,stage:2}))}>Yes, Link Existing Parent</button></div></>:<><h2>Confirm Parent Linking</h2><p>The new student <b>{studentForm.name||'Student'}</b> will be linked to this existing Parent Account.</p><ul><li>Existing Parent mobile and password will remain unchanged.</li><li>Each child's admission, fees, attendance and results remain separate.</li><li>Only this school's Parent Account will be used.</li></ul><div className="actions"><button type="button" className="secondary" onClick={()=>setParentLinkPrompt(v=>({...v,stage:1}))}>Back</button><button type="button" className="primary" onClick={()=>{const markComplete=parentLinkPrompt.markComplete;setParentLinkPrompt(null);saveStudent({preventDefault:()=>{}},markComplete,parentLinkPrompt.parentUid);}}>DONE – Link This Child</button></div></>}</div></div>}
  {showStudentForm&&<div className="overlay"><form className="modal" style={{maxWidth:760,maxHeight:'90vh',overflowY:'auto'}} onSubmit={e=>{if(admissionFormStep<5){e.preventDefault();setAdmissionFormStep(v=>Math.min(5,v+1));return;}saveStudent(e);}}><h2>{editingStudent?'Edit Student':'Add New Student'}</h2>{studentError&&<div role="alert" style={{color:'#991b1b',background:'#fee2e2',border:'1px solid #fecaca',padding:12,borderRadius:8,marginBottom:12,whiteSpace:'pre-wrap'}}>{studentError}</div>}<div style={{display:'flex',gap:6,margin:'12px 0',flexWrap:'wrap'}}>{['Student Details','Parents Details','Address','School Records','Fee Structure'].map((label,i)=><button key={label} type="button" onClick={()=>setAdmissionFormStep(i+1)} style={{...secondary,background:admissionFormStep===i+1?'#2457d6':'#eef2ff',color:admissionFormStep===i+1?'#fff':'#1e40af',flex:'1 1 110px'}}>{i+1}. {label}</button>)}</div><div style={{height:6,background:'#e2e8f0',borderRadius:9,overflow:'hidden',marginBottom:14}}><div style={{height:'100%',width:`${admissionFormStep*20}%`,background:'#16865b',transition:'width .2s'}}/></div><h3 style={{color:'#1d4ed8',margin:'8px 0 12px'}}>{['Part 1 – Student Details','Part 2 – Father & Mother Details','Part 3 – Address Details','Part 4 – School & Documents','Part 5 – Fee Structure'][admissionFormStep-1]}</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:12}}>{(admissionFormStep===1? [['name','Student Name',true],['dob','Date of Birth',false],['gender','Gender',false],['className','Class',true],['studentAadhaar','Student Aadhaar Number',false],['whatsapp','Student WhatsApp Number',false]]:admissionFormStep===2? [['fatherName','Father Name',false],['fatherAadhaar','Father Aadhaar Number',false],['phone','Father Mobile Number (Parent Login ID)',false],['motherName','Mother Name',false],['motherAadhaar','Mother Aadhaar Number',false],['fatherOccupation','Father Occupation',false],['motherOccupation','Mother Occupation',false]]:admissionFormStep===3? [['address','Full Address',false],['village','Village / Mohalla',false],['postOffice','Post Office',false],['district','District',false],['state','State',false],['pinCode','PIN Code',false],['email','Email (Optional)',false]]:admissionFormStep===4? [['admissionNo','Admission Number',false],['penNumber','PEN Number',false],['admissionDate','Admission Date',false],['section','Section',false],['previousSchool','Previous School',false],['previousClass','Previous Class',false],['birthCertificate','Birth Certificate / Document',false],['transferCertificate','Transfer Certificate / Document',false]]:[]).map(([key,label,required])=><label key={key} style={labelStyle}>{label}{key==='className'?<select style={inputStyle} value={studentForm[key]} onChange={e=>setStudentForm({...studentForm,className:e.target.value,section:''})}><option value="">Select Class</option>{admissionClassNames.map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select>:key==='section'?<select style={inputStyle} value={studentForm.section||''} onChange={e=>setStudentForm({...studentForm,section:e.target.value})} disabled={!studentForm.className||(!admissionSectionOptions.length&&!studentForm.section)}><option value="">{!studentForm.className?'Select Class First':admissionSectionOptions.length?'Select Section':'No Sections Configured'}</option>{admissionSectionOptions.map(section=><option key={section} value={section}>{section}</option>)}{studentForm.section&&!admissionSectionOptions.includes(studentForm.section)&&<option value={studentForm.section}>{studentForm.section} (Existing)</option>}</select>:key==='gender'?<select style={inputStyle} value={studentForm[key]} onChange={e=>setStudentForm({...studentForm,[key]:e.target.value})}><option value="">Select</option><option>Male</option><option>Female</option><option>Other</option></select>:(key==='dob'||key==='admissionDate')?<input type="date" style={inputStyle} value={studentForm[key]||''} onChange={e=>setStudentForm({...studentForm,[key]:e.target.value})}/>:key==='address'?<textarea style={inputStyle} rows="2" value={studentForm[key]||''} onChange={e=>setStudentForm({...studentForm,[key]:e.target.value})}/>:key.toLowerCase().includes('aadhaar')?<div style={{display:'flex',gap:6}}><input type={aadhaarVisibility[key==='studentAadhaar'?'student':key==='fatherAadhaar'?'father':'mother']?'text':'password'} inputMode="numeric" maxLength={12} style={{...inputStyle,flex:1,minWidth:0}} value={studentForm[key]||''} onChange={e=>setStudentForm({...studentForm,[key]:e.target.value.replace(/\D/g,'').slice(0,12)})} placeholder="12-digit Aadhaar"/><button type="button" style={secondary} onClick={()=>setAadhaarVisibility(v=>({...v,[key==='studentAadhaar'?'student':key==='fatherAadhaar'?'father':'mother']:!v[key==='studentAadhaar'?'student':key==='fatherAadhaar'?'father':'mother']}))}>{aadhaarVisibility[key==='studentAadhaar'?'student':key==='fatherAadhaar'?'father':'mother']?'Hide':'Show'}</button></div>:<input required={required} type={key==='email'?'email':'text'} style={inputStyle} value={studentForm[key]||''} onChange={e=>setStudentForm({...studentForm,[key]:e.target.value})}/>}</label>)}</div>{admissionFormStep===1&&<div style={{gridColumn:'1/-1',display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12,marginTop:14}}><div style={{border:'1px solid #cbd5e1',borderRadius:10,padding:12}}><h4 style={{margin:'0 0 8px',color:'#1d4ed8'}}>Student Photo</h4><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0]||null;setStudentPhotoFile(file);if(file){const url=URL.createObjectURL(file);setStudentPhotoPreview(url);} }} style={{...inputStyle,padding:8}}/><p style={{fontSize:12,color:'#64748b',margin:'6px 0 0'}}>JPG, PNG or WEBP · Maximum 5 MB · Automatically compressed for free Firestore storage</p>{studentPhotoPreview&&<img src={studentPhotoPreview} alt='Student photo preview' style={{width:76,height:76,objectFit:'cover',borderRadius:10,marginTop:8,border:'1px solid #cbd5e1'}}/>}{studentPhotoFile?<p style={{fontSize:12,color:'#166534',margin:'6px 0 0'}}>Selected: {studentPhotoFile.name}</p>:studentPhotoPreview?<p style={{fontSize:12,color:'#166534',margin:'6px 0 0'}}>Saved photo loaded. Select another to replace.</p>:null}</div><div style={{border:'1px solid #cbd5e1',borderRadius:10,padding:12}}><h4 style={{margin:'0 0 8px',color:'#1d4ed8'}}>Student Aadhaar Card – Front</h4>{isTeacher?<p style={{fontSize:12,color:'#92400e'}}>Aadhaar documents can be uploaded/viewed only by School Admin for privacy.</p>:<div><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setAadhaarFrontFile(e.target.files?.[0]||null)} style={{...inputStyle,padding:8}}/><p style={{fontSize:12,color:'#64748b',margin:'6px 0 0'}}>Image or PDF · Maximum 8 MB</p>{aadhaarFrontFile?<p style={{fontSize:12,color:'#166534',margin:'6px 0 0'}}>Selected: {aadhaarFrontFile.name}</p>:studentForm.aadhaarFrontPath?<p style={{fontSize:12,color:'#166534',margin:'6px 0 0'}}>Front already uploaded. Select another to replace.</p>:null}</div>}</div><div style={{border:'1px solid #cbd5e1',borderRadius:10,padding:12}}><h4 style={{margin:'0 0 8px',color:'#1d4ed8'}}>Student Aadhaar Card – Back</h4>{isTeacher?<p style={{fontSize:12,color:'#92400e'}}>Aadhaar documents can be uploaded/viewed only by School Admin for privacy.</p>:<div><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setAadhaarBackFile(e.target.files?.[0]||null)} style={{...inputStyle,padding:8}}/><p style={{fontSize:12,color:'#64748b',margin:'6px 0 0'}}>Image or PDF · Maximum 8 MB</p>{aadhaarBackFile?<p style={{fontSize:12,color:'#166534',margin:'6px 0 0'}}>Selected: {aadhaarBackFile.name}</p>:studentForm.aadhaarBackPath?<p style={{fontSize:12,color:'#166534',margin:'6px 0 0'}}>Back already uploaded. Select another to replace.</p>:null}</div>}</div></div>}{admissionFormStep===2&&<div style={{marginTop:12,padding:12,border:'1px solid #bfdbfe',borderRadius:9,background:'#eff6ff'}}><h3 style={{margin:'0 0 8px',color:'#1d4ed8'}}>Parent Login (Optional)</h3><label style={labelStyle}>Create Parent Password<div style={{display:'flex',gap:8,alignItems:'center'}}><input type={parentPasswordVisible?'text':'password'} minLength={6} style={{...inputStyle,flex:1,minWidth:0}} value={studentForm.parentLoginPassword||''} onChange={e=>setStudentForm({...studentForm,parentLoginPassword:e.target.value})} placeholder="At least 6 characters" autoComplete="new-password"/><button type="button" onClick={()=>setParentPasswordVisible(v=>!v)} aria-label={parentPasswordVisible?'Hide password':'Show password'} title={parentPasswordVisible?'Hide password':'Show password'} style={{border:'1px solid #cbd5e1',background:'#fff',borderRadius:8,padding:'10px 12px',fontSize:18,cursor:'pointer',minWidth:48}}>{parentPasswordVisible?'🙈':'👁️'}</button></div></label><p style={{fontSize:12,color:'#475569',margin:'6px 0 0'}}>Parent will log in with this mobile number. If this number already has a Parent Login in this school, the app will ask you to confirm linking before the student is saved; do not enter a new password. Enter a password only when creating a Parent Login for the first child. Password is sent only to Firebase Authentication and is never stored in Firestore. School Admin cannot reset an existing Parent password from this form.</p></div>}{admissionFormStep===4&&(academicSetupLoading?<p style={{fontSize:12,color:'#64748b'}}>Loading this school's Classes & Sections…</p>:activeAcademicSession?<p style={{fontSize:12,color:'#64748b'}}>Sections are loaded from Classes & Sections · Session {activeAcademicSession.name}.</p>:<p style={{fontSize:12,color:'#b45309'}}>No active Academic Session found. Set up a session and classes in Classes & Sections to use the linked Section dropdown.</p>)}{admissionFormStep===5&&<><h3 style={{gridColumn:'1/-1',margin:'10px 0 0',color:'#1d4ed8'}}>Fee Setup · Academic Year</h3><label style={labelStyle}>Academic Year<input style={inputStyle} value={studentForm.academicYear||'2026-27'} onChange={e=>setStudentForm({...studentForm,academicYear:e.target.value})} placeholder="2026-27"/></label><label style={labelStyle}>Admission Type<select style={inputStyle} value={studentForm.admissionType||'New Admission'} onChange={e=>setStudentForm({...studentForm,admissionType:e.target.value})}><option>New Admission</option><option>Renewal</option></select></label><label style={labelStyle}>{studentForm.admissionType==='Renewal'?'Renewal Fee (₹)':'Admission Fee (₹)'}<input type="number" min="0" style={inputStyle} value={studentForm.admissionType==='Renewal'?(studentForm.renewalFee??'2000'):(studentForm.admissionFee??'3000')} onChange={e=>setStudentForm({...studentForm,[studentForm.admissionType==='Renewal'?'renewalFee':'admissionFee']:e.target.value})}/></label><label style={labelStyle}>Admission/Renewal Status<select style={inputStyle} value={studentForm.admissionFeeStatus||'Pending'} onChange={e=>setStudentForm({...studentForm,admissionFeeStatus:e.target.value})}><option>Pending</option><option>Paid</option></select></label><label style={labelStyle}>Annual Exam Fee (₹)<input type="number" min="0" style={inputStyle} value={studentForm.examFee||'0'} onChange={e=>setStudentForm({...studentForm,examFee:e.target.value})}/></label><label style={labelStyle}>Exam Fee Status<select style={inputStyle} value={studentForm.examFeeStatus||'Pending'} onChange={e=>setStudentForm({...studentForm,examFeeStatus:e.target.value})}><option>Pending</option><option>Paid</option></select></label><label style={labelStyle}>Monthly School Fee (₹)<input type="number" min="0" style={inputStyle} value={studentForm.monthlySchoolFee||''} onChange={e=>setStudentForm({...studentForm,monthlySchoolFee:e.target.value})}/></label><label style={labelStyle}>Transport Required?<select style={inputStyle} value={studentForm.transportOpted||'No'} onChange={e=>setStudentForm({...studentForm,transportOpted:e.target.value})}><option>No</option><option>Yes</option></select></label>{studentForm.transportOpted==='Yes'&&<><label style={labelStyle}>Van Start Date<input type="date" style={inputStyle} value={studentForm.vanStartDate||studentForm.admissionDate||''} onChange={e=>setStudentForm({...studentForm,vanStartDate:e.target.value})}/></label><label style={labelStyle}>Van Route<select style={inputStyle} value={studentForm.vanRoute||''} onChange={e=>{const rates={Basrahi:900,Bake:750,Alipur:850,Pilkhuwa:600,Mauaima:600,Dubahi:650};setStudentForm({...studentForm,vanRoute:e.target.value,monthlyVanFee:String(rates[e.target.value]||0)})}}><option value="">Select Route</option>{['Basrahi','Bake','Alipur','Pilkhuwa','Mauaima','Dubahi'].map(r=><option key={r}>{r}</option>)}</select></label><label style={labelStyle}>Monthly Van Fee (₹)<input type="number" min="0" style={inputStyle} value={studentForm.monthlyVanFee||'0'} onChange={e=>setStudentForm({...studentForm,monthlyVanFee:e.target.value})}/></label></>}<label style={labelStyle}>Other Fee Name (Optional)<input style={inputStyle} value={studentForm.otherFeeName||''} onChange={e=>setStudentForm({...studentForm,otherFeeName:e.target.value})}/></label><label style={labelStyle}>Other Fee Amount (₹)<input type="number" min="0" style={inputStyle} value={studentForm.otherFeeAmount||'0'} onChange={e=>setStudentForm({...studentForm,otherFeeAmount:e.target.value})}/></label><div style={{gridColumn:'1/-1',background:'#eff6ff',padding:12,borderRadius:8,fontSize:13}}>Fee summary: Admission/Renewal ₹{Number(studentForm.admissionType==='Renewal'?studentForm.renewalFee:studentForm.admissionFee)||0} · Exam ₹{Number(studentForm.examFee)||0} · Monthly School ₹{Number(studentForm.monthlySchoolFee)||0} · Monthly Van ₹{studentForm.transportOpted==='Yes'?Number(studentForm.monthlyVanFee)||0:0} · Other ₹{Number(studentForm.otherFeeAmount)||0}</div></>}<p style={{fontSize:12,color:'#64748b'}}>School: {isSuper?(school==='All Schools'?'Select a school from the top list':schools.find(s=>s.id===school)?.name):profile?.schoolName}</p><div className="actions"><button type="button" className="secondary" onClick={()=>setShowStudentForm(false)}>Cancel</button>{admissionFormStep>1&&<button type="button" className="secondary" onClick={()=>setAdmissionFormStep(v=>Math.max(1,v-1))}>Previous</button>}<button type="button" className="secondary" disabled={savingStudent} onClick={()=>saveStudent({preventDefault:()=>{}},false)}>{savingStudent?'Saving...':'Save Progress (Incomplete)'}</button>{admissionFormStep<5?<button type="button" className="primary" onClick={()=>setAdmissionFormStep(v=>Math.min(5,v+1))}>Next Part</button>:<button className="primary" disabled={savingStudent}>{savingStudent?'Saving...':'Save / Update Student'}</button>}</div></form></div>}
  {showDataTransfer&&<div className="overlay"><div className="modal" style={{maxWidth:620,maxHeight:'92vh',overflowY:'auto'}}>
   <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10}}><h2 style={{margin:0}}>Export / Import Data</h2><button type="button" style={secondary} onClick={()=>setShowDataTransfer(false)}>✕ Close</button></div>
   <p style={{fontSize:13,color:'#64748b'}}>School data tools. Existing student import and PDF download workflows are reused.</p>
   <div style={{display:'flex',gap:8,margin:'12px 0'}}><button type="button" style={dataTransferTab==='export'?primary:secondary} onClick={()=>{setDataTransferTab('export');setDataTransferMessage('');}}>⬇ Export</button><button type="button" style={dataTransferTab==='import'?primary:secondary} onClick={()=>{setDataTransferTab('import');setDataTransferMessage('');}}>⬆ Import</button></div>
   {dataTransferTab==='export'?<>
    <div style={{marginBottom:12}}>
     <div style={labelStyle}>1. What do you want to export? (Select one or more)</div>
     <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:8}}>
      {[['students','Students'],['fees','Fees Records'],['results','Results / Marks']].map(([value,title])=><label key={value} style={{display:'flex',alignItems:'center',gap:8,padding:11,border:'1px solid #cbd5e1',borderRadius:9,background:dataTransferTypes.includes(value)?'#eff6ff':'#fff',color:'#1e293b',fontWeight:600}}>
       <input type="checkbox" checked={dataTransferTypes.includes(value)} onChange={e=>setDataTransferTypes(old=>e.target.checked?[...old,value]:old.filter(x=>x!==value))}/>{title}
      </label>)}
     </div>
     <button type="button" style={{...secondary,marginTop:8}} onClick={()=>setDataTransferTypes(dataTransferTypes.length===3?[]:['students','fees','results'])}>{dataTransferTypes.length===3?'Clear All':'Select All (Students + Fees + Results)'}</button>
    </div>
    <label style={labelStyle}>2. Academic Year<select style={inputStyle} value={dataTransferYear} onChange={e=>setDataTransferYear(e.target.value)}><option value="2026-27">Current Year (2026–27)</option><option value="2025-26">2025–26</option><option value="2024-25">2024–25</option><option value="All Years">All Years</option></select></label>
    <label style={labelStyle}>3. Class (All Classes or one class)<select style={inputStyle} value={dataTransferClass} onChange={e=>setDataTransferClass(e.target.value)}><option value="All Classes">All Classes</option>{getClassOptionsWithLegacy(schoolClassSetup).map(c=>c.value).sort((a,b)=>String(getClassLabel(a)).localeCompare(String(getClassLabel(b)),undefined,{numeric:true,sensitivity:'base'})).map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></label>
    <label style={labelStyle}>4. File Format<select style={inputStyle} value={dataTransferFormat} onChange={e=>setDataTransferFormat(e.target.value)}><option value="json">JSON (Backup)</option><option value="csv">CSV (Excel compatible)</option></select></label>
    <p style={{fontSize:12,color:'#64748b'}}>Multiple selected record types will be included together in one export file. Student PDF record download remains available through the existing PDF Centre.</p>
    <div className="actions"><button type="button" style={secondary} onClick={()=>{setDownloadScope('all');setDownloadClass('');setDownloadStudentId('');setDownloadStatus('All');setDownloadParts([1,2,3,4,5]);setDownloadFormat('combined');setShowDataTransfer(false);setShowStudentDownload(true);}}>Student PDF Centre</button><button type="button" style={primary} disabled={dataTransferBusy||!dataTransferTypes.length} onClick={runDataTransfer}>{dataTransferBusy?'Preparing...':'Export Data'}</button></div>
   </>:<>
    <label style={labelStyle}>What do you want to import?<select style={inputStyle} value="students" disabled><option value="students">Students (CSV – existing importer)</option></select></label>
    <p style={{fontSize:13,color:'#475569'}}>Student import uses the existing CSV importer and its current validation. Fees and Results import are not enabled yet; safe duplicate checks and restore rules are required first.</p>
    <div className="actions"><button type="button" style={secondary} onClick={()=>{setStudentImportError('');setStudentImportRows([]);setStudentImportFile('');setStudentImportType('Renewal');setShowDataTransfer(false);setShowStudentImport(true);}}>Continue to Student CSV Import</button><button type="button" style={secondary} onClick={removeImportedStudents}>Remove Imported Students</button></div>
   </>}
   {dataTransferMessage&&<p style={{marginTop:12,padding:10,borderRadius:8,background:'#eff6ff',color:'#1e40af',fontSize:13}}>{dataTransferMessage}</p>}
  </div></div>}
  {showStudentDownload&&<div className="overlay"><div className="modal" style={{maxWidth:680,maxHeight:'92vh',overflowY:'auto'}}>
   <h2>Student Records PDF Centre</h2>
   <p style={{fontSize:13,color:'#64748b',marginTop:-6}}>Download actual student records already saved in this school's database. No student data will be changed.</p>
   <label style={labelStyle}>Download Selection<select style={inputStyle} value={downloadScope} onChange={e=>setDownloadScope(e.target.value)}><option value="single">Single Student</option><option value="class">One Class – All Students</option><option value="all">All Classes – Complete School</option></select></label>
   {downloadScope==='single'&&<label style={labelStyle}>Select Student<select style={inputStyle} value={downloadStudentId} onChange={e=>setDownloadStudentId(e.target.value)}><option value="">Select Student</option>{studentDownloadRecords.map(st=><option key={st.id} value={st.id}>{st.name} · {getClassLabel(st.className)} · {st.admissionNo||st.id}</option>)}</select></label>}
   {downloadScope==='class'&&<label style={labelStyle}>Select Class<select style={inputStyle} value={downloadClass} onChange={e=>setDownloadClass(e.target.value)}><option value="">Select Class</option>{downloadClasses.map(c=><option key={c} value={c}>{getClassLabel(c)} ({studentDownloadRecords.filter(st=>st.className===c).length} students)</option>)}</select></label>}
   <label style={labelStyle}>Student Status<select style={inputStyle} value={downloadStatus} onChange={e=>setDownloadStatus(e.target.value)}><option>All</option><option>Complete</option><option>Incomplete</option><option>Active</option><option>Transferred</option></select></label>
   {downloadScope==='all'&&<div style={{background:'#eff6ff',padding:12,borderRadius:8,margin:'10px 0'}}><b>School-wise Student Count</b><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:7,marginTop:8}}>{downloadClasses.map(c=><div key={c} style={{background:'#fff',padding:8,borderRadius:6,fontSize:12}}>{getClassLabel(c)}: <b>{studentDownloadRecords.filter(st=>st.className===c).length}</b></div>)}</div><div style={{marginTop:8,fontWeight:700}}>Total Students: {studentDownloadRecords.length}</div></div>}
   <h3 style={{marginBottom:5,color:'#1d4ed8'}}>Select Parts</h3>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:8}}>{admissionDownloadParts.map(part=><label key={part.id} style={{display:'flex',alignItems:'center',gap:8,padding:9,border:'1px solid #e2e8f0',borderRadius:8,fontSize:13}}><input type="checkbox" checked={downloadParts.includes(part.id)} onChange={e=>setDownloadParts(old=>e.target.checked?[...old,part.id].sort():old.filter(x=>x!==part.id))}/>{part.title}</label>)}</div>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><button type="button" style={secondary} onClick={()=>setDownloadParts([1,2,3,4,5])}>Select All 5 Parts</button><button type="button" style={secondary} onClick={()=>setDownloadParts([])}>Clear Parts</button></div>
   <label style={labelStyle}>PDF Format<select style={inputStyle} value={downloadFormat} onChange={e=>setDownloadFormat(e.target.value)}><option value="combined">Combined PDF</option><option value="parts">Separate PDF for each Part (per student)</option><option value="classes">Separate class-wise PDFs</option></select></label>
   <p style={{fontSize:12,color:'#64748b'}}>Aadhaar numbers, where saved, are included in the authorized School Admin's PDF. Only existing saved fields are exported.</p>
   <div className="actions"><button type="button" style={secondary} onClick={()=>setShowStudentDownload(false)}>Cancel</button><button type="button" style={primary} disabled={downloadingStudents||!downloadParts.length||(downloadScope==='single'&&!downloadStudentId)||(downloadScope==='class'&&!downloadClass)||!selectedDownloadRecords.length} onClick={downloadStudentRecords}>{downloadingStudents?'Preparing PDF...':'Download PDF'}</button></div>
  </div></div>}
  {transferStudent&&<div className="overlay"><div className="modal" style={{maxWidth:620}}><h2>Transfer Out / School Leaving</h2><p style={{color:'#64748b'}}>This will remove the student from active lists but preserve the admission record and history.</p><form onSubmit={confirmStudentTransfer} style={{display:'grid',gap:12}}><label style={labelStyle}>Student<input style={inputStyle} value={`${transferStudent.name||''} · ${transferStudent.admissionNo||''}`} readOnly/></label><label style={labelStyle}>Leaving Date<input type="date" required style={inputStyle} value={transferForm.leavingDate} onChange={e=>setTransferForm(v=>({...v,leavingDate:e.target.value}))}/></label><label style={labelStyle}>Leaving Reason (Required)<textarea required rows={3} style={inputStyle} value={transferForm.reason} onChange={e=>setTransferForm(v=>({...v,reason:e.target.value}))} placeholder="Write why the student is leaving the school..."/></label><label style={labelStyle}>New School Name (Optional)<input style={inputStyle} value={transferForm.newSchoolName} onChange={e=>setTransferForm(v=>({...v,newSchoolName:e.target.value}))}/></label><label style={labelStyle}>New School Address (Optional)<textarea rows={2} style={inputStyle} value={transferForm.newSchoolAddress} onChange={e=>setTransferForm(v=>({...v,newSchoolAddress:e.target.value}))}/></label><label style={labelStyle}>Remarks (Optional)<textarea rows={2} style={inputStyle} value={transferForm.remarks} onChange={e=>setTransferForm(v=>({...v,remarks:e.target.value}))}/></label><div className="actions"><button type="button" style={secondary} onClick={()=>setTransferStudent(null)}>Cancel</button><button type="submit" style={danger} disabled={transferBusy}>{transferBusy?'Saving...':'Confirm Transfer Out'}</button></div></form></div></div>}
  {viewStudent&&<div className="overlay"><div className="modal" style={{maxWidth:560}}><h2>Student Details</h2>{Object.entries({Name:viewStudent.name,'Admission No.':viewStudent.admissionNo,'PEN Number':viewStudent.penNumber,'Father Name':viewStudent.fatherName,'Mother Name':viewStudent.motherName,Class:`${viewStudent.className||''} ${viewStudent.section||''}`,'Date of Birth':viewStudent.dob,Gender:viewStudent.gender,Phone:viewStudent.phone,WhatsApp:viewStudent.whatsapp,Email:viewStudent.email,Address:viewStudent.address,School:viewStudent.schoolName,'Academic Year':viewStudent.feeConfig?.academicYear||viewStudent.academicYear,'Admission Type':viewStudent.feeConfig?.admissionType,'Admission / Renewal Fee':`₹${viewStudent.feeConfig?.admissionFee??0} · ${viewStudent.feeConfig?.admissionFeeStatus||'Pending'}`,'Annual Exam Fee':`₹${viewStudent.feeConfig?.examFee??0} · ${viewStudent.feeConfig?.examFeeStatus||'Pending'}`,'Monthly School Fee':`₹${viewStudent.feeConfig?.monthlySchoolFee??0}`,'Transport':viewStudent.feeConfig?.transportOpted?`${viewStudent.feeConfig?.vanRoute||''} · ₹${viewStudent.feeConfig?.monthlyVanFee??0}/month`:'No','Van Start Date':viewStudent.feeConfig?.vanStartDate||'—','Other Fee':`${viewStudent.feeConfig?.otherFeeName||'—'} · ₹${viewStudent.feeConfig?.otherFeeAmount??0}`}).map(([k,v])=><p key={k} style={{borderBottom:'1px solid #e2e8f0',padding:'7px 0',margin:0}}><b>{k}:</b> {v||'—'}</p>)}<div className="actions"><button style={secondary} onClick={()=>studentActions(viewStudent,'share')}>Share</button><button style={secondary} onClick={()=>studentActions(viewStudent,'print')}>Print / Download PDF</button><button style={secondary} onClick={()=>studentActions(viewStudent,'copy')}>Copy</button><button style={primary} onClick={()=>setViewStudent(null)}>Close</button></div></div></div>}
 </div>;
}
const styles={center:{minHeight:'100vh',display:'flex',justifyContent:'center',alignItems:'center',padding:20,background:'#eef3fb',fontFamily:'Arial,sans-serif'},loginCard:{width:'100%',maxWidth:460,background:'#fff',padding:28,borderRadius:18,boxShadow:'0 10px 35px rgba(0,0,0,.10)',boxSizing:'border-box'},label:{display:'block',marginTop:14,marginBottom:7,fontWeight:600,color:'#334155'},loginInput:{width:'100%',padding:13,border:'1px solid #cbd5e1',borderRadius:9,fontSize:16,boxSizing:'border-box'},loginButton:{width:'100%',marginTop:22,padding:14,background:'#2457d6',color:'#fff',border:0,borderRadius:9,fontSize:16,fontWeight:700},error:{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8,fontSize:13}};
