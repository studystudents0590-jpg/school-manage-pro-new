import React, { useEffect, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch, setDoc, getDoc, getDocs } from 'firebase/firestore';
import { db } from './firebase';
import { CLASS_OPTIONS, getClassLabel, getClassOptionsWithLegacy, normalizeClassKey } from './classSystem';
const money=n=>'₹'+Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2});
const paymentDateValue=p=>{const raw=p?.paymentDate||p?.entryCreatedAt||p?.createdAt; if(!raw)return ''; if(typeof raw==='string')return raw.slice(0,10); if(typeof raw?.toDate==='function')return raw.toDate().toISOString().slice(0,10); if(typeof raw?.seconds==='number')return new Date(raw.seconds*1000).toISOString().slice(0,10); return '';};
const inputStyle={width:'100%',padding:11,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',fontSize:14,background:'#fff'};
const labelStyle={display:'block',fontWeight:600,fontSize:13,color:'#334155',marginBottom:6};
const primary={background:'#2457d6',color:'#fff',border:0,borderRadius:8,padding:'10px 15px',fontWeight:700,cursor:'pointer'};
const secondary={background:'#eef2ff',color:'#1e40af',border:0,borderRadius:8,padding:'10px 13px',fontWeight:600,cursor:'pointer'};
export default function FinanceModule({active,schoolId,schoolName,students,profile,userId='',isTeacher=false,teacherPermissions={},onBack}){
 const todayLocal=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
 const [payments,setPayments]=useState([]),[structures,setStructures]=useState([]),[discounts,setDiscounts]=useState([]),[expenses,setExpenses]=useState([]);
 const [parentRemarks,setParentRemarks]=useState([]),[remarkStudent,setRemarkStudent]=useState(null),[remarkText,setRemarkText]=useState(''),[remarkFollowUp,setRemarkFollowUp]=useState(''),[remarkStatus,setRemarkStatus]=useState('Pending'),[remarkSaving,setRemarkSaving]=useState(false);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState(''),[paymentSaving,setPaymentSaving]=useState(false);
 const paymentSavingRef=useRef(false);
 const parentCommunicationModule='Parent Communication & Call Remarks';
 const parentCommunicationCan=action=>!isTeacher||teacherPermissions[`${parentCommunicationModule}: ${action}`]===true;
 const canViewParentCommunication=parentCommunicationCan('View');
 const canCallParent=canViewParentCommunication&&parentCommunicationCan('Call');
 const canAddParentRemark=canViewParentCommunication&&parentCommunicationCan('Add');
 const canDeleteParentRemark=canViewParentCommunication&&parentCommunicationCan('Delete');
 const [search,setSearch]=useState(''),[studentSearch,setStudentSearch]=useState(''),[year,setYear]=useState('2026-27'),[studentId,setStudentId]=useState(''),[feeType,setFeeType]=useState('Monthly School Fee'),[amount,setAmount]=useState(''),[paymentDate,setPaymentDate]=useState(todayLocal()),[method,setMethod]=useState('Cash'),[months,setMonths]=useState([]),[notes,setNotes]=useState('');
 const [className,setClassName]=useState(''),[collectionClass,setCollectionClass]=useState(''),[monthlyFee,setMonthlyFee]=useState(''),[admissionFee,setAdmissionFee]=useState(''),[vanFee,setVanFee]=useState(''),[renewalFee,setRenewalFee]=useState(''),[examFee,setExamFee]=useState(''),[otherFee,setOtherFee]=useState('');
 const [expenseTitle,setExpenseTitle]=useState(''),[expenseAmount,setExpenseAmount]=useState(''),[expenseDate,setExpenseDate]=useState(new Date().toISOString().slice(0,10));
 const [expenseDrafts,setExpenseDrafts]=useState([{title:'',amount:'',category:'Other'}]),[expenseSearch,setExpenseSearch]=useState(''),[expensePeriod,setExpensePeriod]=useState('All Time'),[expenseMonth,setExpenseMonth]=useState('All Months'),[expenseDay,setExpenseDay]=useState(new Date().toISOString().slice(0,10)),[expenseYear,setExpenseYear]=useState('All Years');
 const [discountStudent,setDiscountStudent]=useState(''),[discountAmount,setDiscountAmount]=useState(''),[discountReason,setDiscountReason]=useState('');
 const [reportSearch,setReportSearch]=useState(''),[reportClass,setReportClass]=useState('All Classes'),[reportMonth,setReportMonth]=useState('All Months'),[reportFeeType,setReportFeeType]=useState('All Fee Types'),[reportMode,setReportMode]=useState('All Modes');
 const [reportPeriod,setReportPeriod]=useState('Yearly'),[reportDay,setReportDay]=useState(todayLocal()),[reportMonthKey,setReportMonthKey]=useState(todayLocal().slice(0,7)),[reportFrom,setReportFrom]=useState(`${year.slice(0,4)}-04-01`),[reportTo,setReportTo]=useState(todayLocal());
 const [expandedReportClass,setExpandedReportClass]=useState('');
 const [viewReceipt,setViewReceipt]=useState(null),[includeRemainingFees,setIncludeRemainingFees]=useState(false),[includeVanTogether,setIncludeVanTogether]=useState(false),[vanMonths,setVanMonths]=useState([]);
 const [receiptPeriod,setReceiptPeriod]=useState('Daily'),[receiptDay,setReceiptDay]=useState(todayLocal()),[receiptMonth,setReceiptMonth]=useState(todayLocal().slice(0,7)),[receiptYear,setReceiptYear]=useState(year),[receiptClass,setReceiptClass]=useState('All Classes');
 const [duesClass,setDuesClass]=useState('All Classes'),[duesMonth,setDuesMonth]=useState('All Months'),[duesStudentId,setDuesStudentId]=useState(''),[duesSummaryMode,setDuesSummaryMode]=useState('Class-wise');
 const [defaulterPercent,setDefaulterPercent]=useState('20'),[defaulterStudentId,setDefaulterStudentId]=useState('');
 const [followUpSettings,setFollowUpSettings]=useState({minimumPending:2000,manualStudentIds:[],enabled:true}),[followUpSettingsSaving,setFollowUpSettingsSaving]=useState(false);
 const defaultSmsTemplate='Dear Parent, your child {student_name} ({class}) has pending school fees of {pending_fee}. Kindly deposit the outstanding fee at the earliest. For any query, please contact the school office. Thank you, {school_name}.';
 const [smsTemplate,setSmsTemplate]=useState(defaultSmsTemplate),[smsTemplateSaving,setSmsTemplateSaving]=useState(false);
 const [ledgerClass,setLedgerClass]=useState('All Classes'),[ledgerSearch,setLedgerSearch]=useState(''),[ledgerStudentId,setLedgerStudentId]=useState('');
 const [newSession,setNewSession]=useState('2027-28'),[promotionPreview,setPromotionPreview]=useState(false),[feeUpdateClass,setFeeUpdateClass]=useState(''),[bulkSchoolFee,setBulkSchoolFee]=useState(''),[feeUpdateRoute,setFeeUpdateRoute]=useState(''),[bulkVanFee,setBulkVanFee]=useState(''),[sessionBusy,setSessionBusy]=useState(false);
 useEffect(()=>{
  if(!schoolId){setLoading(false);return;}
  setLoading(true);setError('');
  const assignedTeacherClasses=Array.isArray(profile?.classes)?profile.classes:[];
  const allowedTeacherClasses=Array.isArray(teacherPermissions.classAccess)?assignedTeacherClasses.filter(c=>teacherPermissions.classAccess.some(value=>normalizeClassKey(value)===normalizeClassKey(c))):assignedTeacherClasses;
  if(isTeacher&&!allowedTeacherClasses.length){setPayments([]);setStructures([]);setDiscounts([]);setExpenses([]);setLoading(false);return;}
  // Load only the finance collections needed by the selected panel. The
  // teacher's View permission is checked centrally before this module renders.
  // School Admin keeps the original full finance data loading behaviour.
  const needsPayments=!isTeacher||['Fee Collection','Fee Dues','Fee Defaulter Management','Student Ledger','Fee Receipts','Financial Reports'].includes(active);
  const needsStructures=!isTeacher||['Fee Collection','Fee Structure','Fee Dues','Fee Defaulter Management','Student Ledger','Financial Reports'].includes(active);
  const needsDiscounts=!isTeacher||['Fee Dues','Fee Defaulter Management','Student Ledger','Discount & Scholarship','Financial Reports'].includes(active);
  const needsExpenses=!isTeacher||['Expenses','Financial Reports'].includes(active);
  const refs=[];
  if(needsPayments)refs.push(['feePayments',setPayments]);
  if(needsStructures)refs.push(['feeStructures',setStructures]);
  if(needsDiscounts)refs.push(['feeDiscounts',setDiscounts]);
  if(needsExpenses)refs.push(['schoolExpenses',setExpenses]);
  if(['Fee Dues','Fee Defaulter Management'].includes(active)&&canViewParentCommunication)refs.push(['parentCallRemarks',setParentRemarks]);
  const unsubs=refs.map(([name,setter])=>{
   const base=collection(db,name);
   const scoped=isTeacher?query(base,where('schoolId','==',schoolId),where('className','in',allowedTeacherClasses.slice(0,30))):query(base,where('schoolId','==',schoolId));
   return onSnapshot(scoped,snap=>setter(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message));
  });
  setLoading(false);return()=>unsubs.forEach(u=>u());
 },[schoolId,isTeacher,active,profile?.classes,teacherPermissions.classAccess,canViewParentCommunication]);
 useEffect(()=>{
  if(!schoolId)return;
  let live=true;
  getDoc(doc(db,'schoolPermissions',schoolId)).then(snap=>{
   if(!live)return;
   const saved=snap.exists()?snap.data().parentFollowUpSettings:null;
   if(saved&&typeof saved==='object'){setFollowUpSettings({minimumPending:Math.max(0,Number(saved.minimumPending)||2000),manualStudentIds:Array.isArray(saved.manualStudentIds)?saved.manualStudentIds:[],enabled:saved.enabled!==false});if(typeof saved.smsTemplate==='string'&&saved.smsTemplate.trim())setSmsTemplate(saved.smsTemplate);}
  }).catch(e=>console.warn('Follow-up settings could not be loaded:',e));
  return()=>{live=false;};
 },[schoolId]);
 const saveFollowUpSettings=async(next)=>{
  if(isTeacher||profile?.role!=='schooladmin'){setError('Only School Admin can change Defaulter Follow-up settings.');return;}
  setFollowUpSettingsSaving(true);
  try{await setDoc(doc(db,'schoolPermissions',schoolId),{parentFollowUpSettings:{...next,smsTemplate},updatedAt:serverTimestamp(),updatedBy:userId||profile?.uid||''},{merge:true});setFollowUpSettings(next);setMessage('Defaulter Follow-up settings saved. Existing Defaulter calculation is unchanged.');}
  catch(e){setError(e.message||'Follow-up settings could not be saved.');}
  finally{setFollowUpSettingsSaving(false);}
 };
 const saveSmsTemplate=async()=>{
  if(isTeacher||profile?.role!=='schooladmin'){setError('Only School Admin can save the SMS template.');return;}
  if(!smsTemplate.trim()){setError('SMS template cannot be empty.');return;}
  setSmsTemplateSaving(true);
  try{await setDoc(doc(db,'schoolPermissions',schoolId),{parentFollowUpSettings:{...followUpSettings,smsTemplate:smsTemplate.trim()},updatedAt:serverTimestamp(),updatedBy:userId||profile?.uid||''},{merge:true});setSmsTemplate(smsTemplate.trim());setMessage('SMS template saved. It will be used for all students.');}
  catch(e){setError(e.message||'SMS template could not be saved.');}
  finally{setSmsTemplateSaving(false);}
 };
 const isFinanceActiveStudent=s=>!s.passedOut&&!['passed out','transferred','inactive','left','deleted'].includes(String(s.status||'').trim().toLowerCase())&&s.isActive!==false;
 const activeStudents=students.filter(isFinanceActiveStudent);
 const collectionClasses=getClassOptionsWithLegacy([...CLASS_OPTIONS.map(item=>item.value),...students,...payments,...structures].map(item=>typeof item==='string'?item:item.className)).map(item=>item.value);
 const collectionStudents=activeStudents.filter(s=>String(s.className||'').trim()===collectionClass);
 const searchableCollectionStudents=collectionStudents.filter(s=>`${s.name||''} ${s.admissionNo||''} ${s.penNumber||''} ${s.rollNo||''} ${s.rollNumber||''} ${s.fatherName||''} ${s.phone||''} ${s.whatsapp||''} ${s.aadhaarLast4||s.aadhaar||''}`.toLowerCase().includes(studentSearch.toLowerCase().trim()));
 const selectedStudent=students.find(s=>s.id===studentId && String(s.className||'').trim()===collectionClass);
 const activePayments=payments.filter(p=>p.status!=='cancelled');
 const teacherFeeCan=(action,classValue='')=>{
  if(!isTeacher)return true;
  const key=`Fee Collection: ${action}`;
  const has=action==='View'
    ? (teacherPermissions['Fee Status: View']===true
      || teacherPermissions['Fee Collection: View']===true
      || teacherPermissions['Fee Collection']===true)
    : (Object.prototype.hasOwnProperty.call(teacherPermissions,key)
      ? teacherPermissions[key]===true
      : false);
  const classes=Array.isArray(teacherPermissions.classAccess)
    ? (Array.isArray(profile?.classes)?profile.classes:[]).filter(c=>teacherPermissions.classAccess.some(value=>normalizeClassKey(value)===normalizeClassKey(c)))
    : (Array.isArray(profile?.classes)?profile.classes:[]);
  return has && (!classValue || classes.includes(classValue));
 };

 const inYear=d=>{const dt=String(d||'');const y=Number(String(year).slice(0,4));return Number.isFinite(y)&&dt>=`${y}-04-01`&&dt<=`${y+1}-03-31`;};
 const paymentInSelectedYear=p=>year==='All Years'||(p.academicYear?String(p.academicYear)===String(year):inYear(p.paymentDate));
 const paid=activePayments.filter(paymentInSelectedYear).reduce((a,p)=>a+Number(p.amount||0),0);
 const allPaid=activePayments.reduce((a,p)=>a+Number(p.amount||0),0);
 const classStructure=students.map(st=>{const f=structures.find(x=>x.className===st.className);return {student:st,fee:Number(f?.monthlyFee||0),months:12};});
 const charges=classStructure.reduce((a,x)=>a+x.fee*x.months,0)+structures.reduce((a,x)=>a+Number(x.admissionFee||0),0);
 const dues=Math.max(0,charges-paid);
 const studentPayments=activePayments.filter(p=>p.studentId===studentId);
 const studentPaid=studentPayments.reduce((a,p)=>a+Number(p.amount||0),0);
 const monthNames=['April','May','June','July','August','September','October','November','December','January','February','March'];
 const monthlyFeeType=feeType==='Monthly School Fee'||feeType==='Monthly Van Fee';
 const paymentBelongsToSession=(p,session)=>{if(p.academicYear)return String(p.academicYear)===String(session);const date=String(p.paymentDate||'');const start=Number(String(session).slice(0,4));return Number.isFinite(start)&&date>=`${start}-04-01`&&date<=`${start+1}-03-31`;};
 const paidMonths=activePayments.filter(p=>p.studentId===studentId&&p.feeType===feeType&&paymentBelongsToSession(p,year)).flatMap(p=>String(p.months||'').split(',').map(x=>x.trim()).filter(Boolean));
 const toggleMonth=m=>setMonths(old=>old.includes(m)?old.filter(x=>x!==m):[...old,m]);
 const changeCollectionClass=value=>{setCollectionClass(value);setStudentId('');setStudentSearch('');setMonths([]);setAmount('');setError('');};
 const getStudentConfig=st=>st?.feeConfig||{};
 const studentHasVan=st=>{const c=getStudentConfig(st);return Boolean(c.transportOpted===true||c.transportOpted==='Yes')&&Number(c.monthlyVanFee||st?.monthlyVanFee||0)>0;};
 const monthIndex=m=>monthNames.indexOf(m);
 const vanStartMonthFor=st=>{const c=getStudentConfig(st);const d=c.vanStartDate||st?.vanStartDate||st?.admissionDate||'';if(!d)return 'April';const dt=new Date(`${String(d).slice(0,10)}T00:00:00`);if(Number.isNaN(dt.getTime()))return 'April';const mi=(dt.getMonth()+9)%12;return monthNames[mi]||'April';};
 const feeAmountFor=(st,type)=>{const c=getStudentConfig(st);if(type==='Monthly School Fee')return Number(c.monthlySchoolFee??st?.monthlySchoolFee??0);if(type==='Monthly Van Fee')return Number(c.monthlyVanFee??st?.monthlyVanFee??0);if(type==='Admission Fee'||type==='Renewal Fee')return Number(c.admissionFee??st?.admissionFee??st?.renewalFee??0);if(type==='Exam Fee')return Number(c.examFee??st?.examFee??0);if(type==='Other Fee')return Number(c.otherFeeAmount??st?.otherFeeAmount??0);return 0;};
 const changeStudent=value=>{const st=students.find(x=>x.id===value);const nextType=feeType==='Monthly Van Fee'&&!studentHasVan(st)?'Monthly School Fee':feeType;setStudentId(value);setFeeType(nextType);setMonths([]);setVanMonths([]);setIncludeVanTogether(false);setAmount(st?String(feeAmountFor(st,nextType)||''):'');setError('');};
 const changeFeeType=value=>{setFeeType(value);setMonths([]);setVanMonths([]);setIncludeVanTogether(false);setAmount(selectedStudent?String(feeAmountFor(selectedStudent,value)||''):'');};
 const changeYear=value=>{setYear(value);setMonths([]);};
 const monthlyPaymentsFor=(sid,type,session)=>activePayments.filter(p=>p.studentId===sid&&String(p.feeType||'').trim().toLowerCase()===String(type||'').trim().toLowerCase()&&paymentBelongsToSession(p,session));
 const paymentForMonth=(sid,type,session,month)=>monthlyPaymentsFor(sid,type,session).filter(p=>String(p.months||'').split(',').map(x=>x.trim().toLowerCase()).includes(String(month||'').trim().toLowerCase())).sort((a,b)=>String(paymentDateValue(b)||'').localeCompare(String(paymentDateValue(a)||'')))[0]||null;
 const paidMonthsFor=(sid,type,session)=>monthlyPaymentsFor(sid,type,session).flatMap(p=>String(p.months||'').split(',').map(x=>x.trim()).filter(Boolean));
 const monthsDueThrough=(session,student)=>{
  const start=Number(String(session).slice(0,4));
  const now=new Date();
  const sessionEnd=new Date(start+1,2,31,23,59,59);
  const cutoff=now>sessionEnd?12:now<new Date(start,3,1)?0:Math.min(12,Math.max(0,(now.getFullYear()-start)*12+now.getMonth()-3+1));
  return monthNames.slice(0,cutoff);
 };
 const vanStartMonth=vanStartMonthFor(selectedStudent);
 const currentSessionMonth=monthsDueThrough(year,selectedStudent||{}).slice(-1)[0]||'';
 const eligibleMonths=feeType==='Monthly Van Fee'?monthNames.filter(m=>monthIndex(m)>=monthIndex(vanStartMonth)&&monthIndex(m)<=monthIndex(currentSessionMonth)):monthNames.filter(m=>monthIndex(m)<=monthIndex(currentSessionMonth));
 const eligibleVanMonths=monthNames.filter(m=>monthIndex(m)>=monthIndex(vanStartMonth)&&monthIndex(m)<=monthIndex(currentSessionMonth));
 const vanPaidMonths=paidMonthsFor(studentId,'Monthly Van Fee',year);
 const feeDueDetails=(st,session=year)=>{
  const saved=st.feeConfig||{};
  const structure=structures.find(x=>x.className===st.className&&x.academicYear===session);
  const matchesSaved=String(saved.academicYear||st.academicYear||'')===String(session);
  // CSV-imported students intentionally contain zero placeholder fee fields.
  // Always use the selected school's class fee structure for these records.
  const feeSource=st.importSource==='csv-student-import'?structure:(matchesSaved?{monthlyFee:saved.monthlySchoolFee??structure?.monthlyFee,vanFee:saved.transportOpted?(saved.monthlyVanFee??structure?.vanFee):0,admissionFee:saved.admissionType==='New Admission'?(saved.admissionFee??structure?.admissionFee):0,renewalFee:saved.admissionType==='Renewal'?(saved.admissionFee??structure?.renewalFee):0,examFee:saved.examFee??st.examFee??structure?.examFee,otherFee:saved.otherFeeAmount??st.otherFeeAmount??structure?.otherFee,otherFeeName:saved.otherFeeName??st.otherFeeName,admissionFeeStatus:saved.admissionFeeStatus??st.admissionFeeStatus,examFeeStatus:saved.examFeeStatus??st.examFeeStatus}:structure);
  if(!feeSource)return {lines:[],totals:{},grand:0,missingStructure:true};
  const transportOpted=Boolean(saved.transportOpted===true||saved.transportOpted==='Yes'||st.transportOpted===true||st.transportOpted==='Yes');
  const normalizedFeeSource={...feeSource,vanFee:transportOpted?Number(feeSource.vanFee||0):0};
  const dueMonths=monthsDueThrough(session,st);
  const paidFor=(type)=>activePayments.filter(p=>p.studentId===st.id&&p.academicYear===session&&p.feeType===type);
  const paidMonthSet=(type)=>new Set(paidFor(type).flatMap(p=>String(p.months||'').split(',').map(x=>x.trim()).filter(Boolean)));
  const lines=[];
  const addMonthly=(type,label,rate)=>{const paidSet=paidMonthSet(type);const eligible=type==='Monthly Van Fee'?dueMonths.filter(m=>monthIndex(m)>=monthIndex(vanStartMonthFor(st))):dueMonths;eligible.forEach(m=>{if(!paidSet.has(m)&&Number(rate||0)>0)lines.push({month:m,type:label,amount:Number(rate||0)});});};
  addMonthly('Monthly School Fee','Monthly School Fee',normalizedFeeSource.monthlyFee);
  addMonthly('Monthly Van Fee','Van Fee',normalizedFeeSource.vanFee);
  const admissionDate=st.admissionDate||st.admissionOn||st.joiningDate||'';
  const admissionSession=admissionDate?`${String(admissionDate).slice(0,4)}-${String(Number(String(admissionDate).slice(0,4))+1).slice(-2)}`:session;
  const isAdmissionSession=admissionSession===session;
  const selectedAdmissionType=st.importSource==='csv-student-import'?(st.admissionType||'Renewal'):(isAdmissionSession?'New Admission':'Renewal');
  const oneTime=[['Admission Fee','Admission Fee',selectedAdmissionType==='New Admission'?feeSource.admissionFee:0],['Renewal Fee','Renewal Fee',selectedAdmissionType==='Renewal'?feeSource.renewalFee:0],['Exam Fee','Exam Fee',feeSource.examFee],['Other Fee','Other Fee',feeSource.otherFee]];
  const oneTimeDetails=oneTime.map(([type,label,charge])=>{
   const total=Math.max(0,Number(charge||0));
   const transactions=paidFor(type);
   const ledgerPaid=transactions.reduce((a,p)=>a+Number(p.amount||0),0);
   const legacyStatus=type==='Exam Fee'?feeSource.examFeeStatus:type==='Admission Fee'||type==='Renewal Fee'?feeSource.admissionFeeStatus:'';
   const paid=transactions.length?Math.min(total,ledgerPaid):(legacyStatus==='Paid'?total:0);
   const due=Math.max(0,total-paid);
   const paymentDates=[...new Set(transactions.map(paymentDateValue).filter(Boolean).map(String))].sort();
   const displayType=label==='Other Fee'?(feeSource.otherFeeName||label):label;
   if(due>0)lines.push({month:'Annual / One-time',type:displayType,amount:due});
   return {type:displayType,total,paid,due,status:total<=0?'Not Set':due<=0?'Paid':paid>0?'Partially Paid':'Unpaid',paymentDates};
  }).filter(x=>x.total>0);
  const totals={};lines.forEach(x=>totals[x.type]=(totals[x.type]||0)+x.amount);
  const gross=lines.reduce((a,x)=>a+x.amount,0);
  const appliedDiscounts=discounts.filter(x=>x.studentId===st.id&&String(x.academicYear||session)===String(session)&&x.status!=='cancelled'&&Number(x.amount)>0);
  const discountTotal=appliedDiscounts.reduce((a,x)=>a+Number(x.amount||0),0);
  const discountApplied=Math.min(gross,discountTotal);
  return {lines,totals,gross,discountTotal,discountApplied,discountRecords:appliedDiscounts,oneTimeDetails,grand:Math.max(0,gross-discountApplied),missingStructure:false};
 };
 const studentDue=(st)=>feeDueDetails(st).grand;
 const getStudentFeeSummary=(st)=>{
  if(!st)return null;
  const sessionStart=Number(year.slice(0,4));
  const sessionRows=structures.filter(x=>x.className===st.className&&/^\d{4}-\d{2}$/.test(String(x.academicYear||''))&&Number(String(x.academicYear).slice(0,4))<=sessionStart);
  let currentDue=0,previousDue=0;
  sessionRows.forEach(structure=>{
   const sy=Number(String(structure.academicYear).slice(0,4));
   const session=structure.academicYear;
   const isSelected=session===year;
   const now=new Date();
   const cutoff=isSelected?Math.min(12,Math.max(0,(now.getFullYear()-sy)*12+now.getMonth()-3+(now.getDate()>=1?1:0))):(sy<sessionStart?12:0);
   const dueMonthNames=monthNames.slice(0,cutoff);
   const schoolPaid=paidMonthsFor(st.id,'Monthly School Fee',session);
   const vanPaid=paidMonthsFor(st.id,'Monthly Van Fee',session);
   const schoolUnpaid=dueMonthNames.filter(m=>!schoolPaid.includes(m)).length;
   const vanStart=vanStartMonthFor(st);
   const vanUnpaid=dueMonthNames.filter(m=>monthIndex(m)>=monthIndex(vanStart)&&!vanPaid.includes(m)).length;
   const balance=schoolUnpaid*Number(structure.monthlyFee||0)+vanUnpaid*Number(structure.vanFee||0);
   if(isSelected)currentDue+=balance; else if(sy<sessionStart)previousDue+=balance;
  });
  const history=activePayments.filter(p=>p.studentId===st.id).sort((a,b)=>String(b.paymentDate||'').localeCompare(String(a.paymentDate||'')));
  const totalPaid=history.reduce((sum,p)=>sum+Number(p.amount||0),0);
  return {currentDue,previousDue,totalDue:currentDue+previousDue,totalPaid,history};
 };
 const rows=activePayments.filter(paymentInSelectedYear);
 const reportRows=activePayments.filter(p=>paymentInSelectedYear(p)&&`${p.studentName||''} ${p.className||''} ${p.receiptNo||''} ${p.admissionNo||''} ${p.feeType||''} ${p.paymentMode||''} ${p.months||''}`.toLowerCase().includes(reportSearch.toLowerCase().trim()));
 const printDoc=(title,body)=>{const w=window.open('','_blank');if(!w){alert('Please allow pop-ups to print or save PDF.');return;}w.document.write(`<html><head><title>${title}</title><style>body{font-family:Arial;padding:24px;color:#111}h1,h2{margin:0 0 12px}table{border-collapse:collapse;width:100%;margin-top:15px}td,th{border:1px solid #bbb;padding:8px;text-align:left}.muted{color:#555;font-size:12px}@media print{button{display:none}}</style></head><body><h1>${schoolName||'School Manager Pro'}</h1><h2>${title}</h2><p class="muted">Academic Session: ${year} · Generated: ${new Date().toLocaleString()}</p>${body}<script>window.onload=()=>window.print()<\/script></body></html>`);w.document.close();};
 const table=(headers,items)=>`<table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${items.map(row=>`<tr>${row.map(v=>`<td>${String(v??'—').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
 const renderTable=(headers,items)=><div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{items.length?items.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v??'—'}</td>)}</tr>):<tr><td colSpan={headers.length}>No records found.</td></tr>}</tbody></table></div>;
 const shareReport=(title,body)=>{const txt=`${schoolName||'School'}\n${title}\n${body.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').slice(0,2500)}`;if(navigator.share)navigator.share({title,text:txt}).catch(()=>{});else if(navigator.clipboard)navigator.clipboard.writeText(txt).then(()=>setMessage('Report copied. You can share it now.'));else setMessage('Use Print / PDF to save this report.');};
 const actions=(title,body)=><div style={{display:'flex',gap:7,flexWrap:'wrap',margin:'12px 0'}}><button style={secondary} onClick={()=>shareReport(title,body)}>Share</button><button style={secondary} onClick={()=>shareReport(title,body)}>Send</button><button style={secondary} onClick={()=>printDoc(title,body)}>PDF</button><button style={secondary} onClick={()=>printDoc(title,body)}>Print</button></div>;
 const escapeHtml=value=>String(value??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const receiptRemaining=p=>{
  const st=students.find(x=>x.id===p.studentId);
  if(!st)return {groups:[],grand:0};
  const d=feeDueDetails(st,p.academicYear||year);
  const groups=[];
  d.lines.forEach(line=>{let g=groups.find(x=>x.type===line.type);if(!g){g={type:line.type,months:[],amount:0};groups.push(g);}g.months.push(line);g.amount+=Number(line.amount||0);});
  return {groups,gross:d.gross||0,discountTotal:d.discountTotal||0,discountApplied:d.discountApplied||0,discountRecords:d.discountRecords||[],grand:d.grand};
 };
 const receiptItems=p=>Array.isArray(p.items)&&p.items.length?p.items:[{feeType:p.feeType,months:p.months,amount:p.amount}];
 const groupedReceiptPayments=rows=>{
  const map=new Map();
  rows.forEach(p=>{const key=p.receiptNo||p.id;if(!map.has(key))map.set(key,{...p,items:[],amount:0});const g=map.get(key);g.items.push({feeType:p.feeType,months:p.months,amount:p.amount});g.amount+=Number(p.amount||0);});
  return [...map.values()].sort((a,b)=>String(b.paymentDate||'').localeCompare(String(a.paymentDate||'')));
 };
 const receiptTotal=p=>receiptItems(p).reduce((a,x)=>a+Number(x.amount||0),0);
 const receiptText=(p,includeRemaining=false)=>{
  const base=[schoolName||'School Manager Pro','FEE PAYMENT RECEIPT',`Receipt No: ${p.receiptNo||'—'}`,`Student: ${p.studentName||'—'}`,`Admission No: ${p.admissionNo||'—'}`,`Class: ${p.className||'—'}`,`Academic Session: ${p.academicYear||year}`,`Payment Date: ${p.paymentDate||'—'}`,'PAYMENT DETAILS',...receiptItems(p).map(x=>`${x.feeType}: ${x.months||'—'} — ${money(x.amount)}`),`Amount Received: ${money(receiptTotal(p))}`,`Payment Mode: ${p.paymentMode||'—'}`,`Notes: ${p.notes||'—'}`];
  if(includeRemaining){const d=receiptRemaining(p);base.push('REMAINING FEES');if(d.groups.length)d.groups.forEach(g=>{base.push(`${g.type}: ${money(g.amount)}`);if(g.months.length)base.push(g.months.map(x=>`${x.month} ${money(x.amount)}`).join(' · '));});else base.push('No remaining fee recorded.');if(d.discountApplied>0)base.push(`Discount / Scholarship: -${money(d.discountApplied)}`);base.push(`Total Remaining: ${money(d.grand)}`);}
  base.push('Thank you.');return base.join('\n');
 };
 const receiptHtml=(p,includeRemaining=false)=>{
  const d=includeRemaining?receiptRemaining(p):{groups:[],grand:0};
  const remainingBlock=includeRemaining?`<h3>Remaining Fee Details</h3>${d.groups.length?d.groups.map(g=>`<div class="due-line"><b>${escapeHtml(g.type)} — ${money(g.amount)}</b><div class="months">${g.months.map(x=>`${escapeHtml(x.month)} ${money(x.amount)}`).join(' · ')}</div></div>`).join(''):'<p>No remaining fee recorded.</p>'}${d.discountApplied>0?`<div class="due-line"><b>Discount / Scholarship</b><strong>-${money(d.discountApplied)}</strong><div class="months">Applied discount for this student and session</div></div>`:''}<div class="total"><span>Total Remaining</span><strong>${money(d.grand)}</strong></div>`:'';
  return `<div class="receipt"><div class="top"><div><div class="school">${escapeHtml(schoolName||'School Manager Pro')}</div><div class="tag">OFFICIAL FEE RECEIPT</div></div><div class="stamp">PAID</div></div><div class="meta"><span><b>Receipt No.</b><br>${escapeHtml(p.receiptNo)}</span><span><b>Payment Date</b><br>${escapeHtml(p.paymentDate)}</span><span><b>Academic Session</b><br>${escapeHtml(p.academicYear||year)}</span></div><h3>Student Details</h3><div class="details"><span><b>Student Name</b><br>${escapeHtml(p.studentName)}</span><span><b>Admission No.</b><br>${escapeHtml(p.admissionNo)}</span><span><b>Class</b><br>${escapeHtml(p.className)}</span></div><h3>Payment Details</h3><table><thead><tr><th>Fee Description</th><th>Month(s)</th><th>Amount</th></tr></thead><tbody>${receiptItems(p).map(x=>`<tr><td>${escapeHtml(x.feeType)}</td><td>${escapeHtml(x.months||'—')}</td><td>${money(x.amount)}</td></tr>`).join('')}</tbody></table><div class="total"><span>Amount Received</span><strong>${money(receiptTotal(p))}</strong></div>${remainingBlock}<div class="details small"><span><b>Payment Mode</b><br>${escapeHtml(p.paymentMode)}</span><span><b>Notes</b><br>${escapeHtml(p.notes||'—')}</span></div><div class="foot"><span>Computer generated receipt</span><span>Authorized Signature</span></div></div>`;
 };
 const receiptPrint=(p,includeRemaining=false)=>{
  const w=window.open('','_blank');
  if(!w){alert('Please allow pop-ups to print or save PDF.');return;}
  const html=receiptHtml(p,includeRemaining);
  w.document.write(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fee Receipt ${escapeHtml(p.receiptNo||'')}</title>
  <style>
  *{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#111;background:#eef2f7}
  .toolbar{position:sticky;top:0;z-index:5;background:#172554;color:white;padding:10px 12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px}
  .toolbar button,.toolbar select{padding:8px 10px;border:0;border-radius:6px;font-weight:600}
  .sheet{width:210mm;min-height:0;margin:16px auto;background:#fff;padding:7mm;box-shadow:0 2px 14px #0002}
  .receipt{width:100%;max-width:none;margin:0;border:1.4px solid #1e3a8a;border-radius:8px;padding:5mm;overflow-wrap:anywhere}
  .top,.meta,.details,.total,.foot{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .school{font-size:20px;font-weight:800;color:#1e3a8a}.tag{font-size:9px;letter-spacing:1.2px;color:#64748b;margin-top:3px}
  .stamp{border:1.5px solid #15803d;color:#15803d;padding:5px 12px;border-radius:6px;font-weight:800;font-size:11px}
  .meta,.details{background:#f8fafc;padding:7px;margin:8px 0;font-size:10px;gap:8px}
  .receipt h3{font-size:11px;color:#1e3a8a;margin:9px 0 4px}
  .receipt table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px;margin:5px 0}
  .receipt th,.receipt td{border:1px solid #cbd5e1;padding:5px;vertical-align:top;overflow-wrap:anywhere}
  .receipt th{background:#eff6ff}
  .total{align-items:center;background:#eff6ff;padding:7px;margin-top:7px;border-radius:5px;font-size:12px}
  .total strong{font-size:16px;color:#1e3a8a}.due-line{padding:3px 0;border-bottom:1px solid #e2e8f0;font-size:10px}
  .months{font-size:9px;color:#64748b;margin-top:1px}.small{font-size:10px}
  .foot{border-top:1px dashed #94a3b8;padding-top:12px;margin-top:14px;color:#64748b;font-size:9px}
  @page{size:A4 portrait;margin:5mm}
  @media print{body{background:white}.toolbar{display:none!important}.sheet{width:auto;min-height:0;margin:0;padding:0;box-shadow:none}.receipt{break-inside:avoid;page-break-inside:avoid}}
  @media screen and (max-width:800px){.sheet{width:100%;padding:10px;margin:0}.toolbar{position:relative}}
  </style></head><body>
  <div class="toolbar"><b>Receipt Print Setup</b><label>Paper <select id="paper"><option value="A4">A4</option><option value="Letter">Letter</option></select></label><label>Size <select id="scale"><option value="100">100%</option><option value="90">90%</option><option value="80">80%</option><option value="70">70%</option><option value="60">60%</option><option value="50">50%</option><option value="45">45%</option><option value="40">40%</option></select></label><button id="fit">Fit on One Page</button><button id="print">Print / Save PDF</button></div>
  <div class="sheet" id="sheet">${html}</div>
  <script>
  const sheet=document.getElementById('sheet'),receipt=sheet.querySelector('.receipt'),scale=document.getElementById('scale'),paper=document.getElementById('paper');
  function apply(){receipt.style.zoom=(Number(scale.value)||100)/100;document.documentElement.style.setProperty('--paper',paper.value);}
  scale.addEventListener('change',apply);
  paper.addEventListener('change',()=>{document.querySelector('style').textContent=document.querySelector('style').textContent.replace(/@page\\{size:[^;]+;/,'@page{size:'+paper.value+' portrait;');});
  document.getElementById('fit').onclick=()=>{receipt.style.zoom='1';const available=paper.value==='A4'?1040:930;const ratio=Math.min(1,available/receipt.offsetHeight);const pct=Math.max(40,Math.floor(ratio*100));scale.value=String([100,90,80,70,60,50,45,40].reduce((best,v)=>Math.abs(v-pct)<Math.abs(best-pct)?v:best,60));apply();};
  document.getElementById('print').onclick=()=>window.print();
  window.addEventListener('load',()=>{document.getElementById('fit').click();});
  </script></body></html>`);
  w.document.close();
 };
 const shareReceipt=async(p,includeRemaining=false)=>{const txt=receiptText(p,includeRemaining);if(navigator.share){try{await navigator.share({title:`Fee Receipt ${p.receiptNo}`,text:txt});}catch(_){}}else if(navigator.clipboard){try{await navigator.clipboard.writeText(txt);setMessage('Receipt details copied. You can paste and share them.');}catch(_){setMessage('Copy not available on this browser.');}}else setMessage('Sharing is not supported on this browser.');};
 const copyReceipt=async(p,includeRemaining=false)=>{try{await navigator.clipboard.writeText(receiptText(p,includeRemaining));setMessage('Receipt copied successfully.');}catch(_){setMessage('Copy is not available. Please use Share or Print.');}};
 const receiptCard=p=>p&&<div style={{border:'2px solid #1e3a8a',borderRadius:14,padding:16,margin:'16px 0',background:'#fff',boxShadow:'0 8px 24px rgba(15,23,42,.08)'}}><div style={{display:'flex',justifyContent:'space-between',gap:10,alignItems:'center',flexWrap:'wrap'}}><div><div style={{fontSize:22,fontWeight:800,color:'#1e3a8a'}}>{schoolName||'School Manager Pro'}</div><div style={{fontSize:12,letterSpacing:1.5,color:'#64748b'}}>OFFICIAL FEE RECEIPT</div></div><span style={{padding:'7px 16px',border:'2px solid #16a34a',borderRadius:8,color:'#15803d',fontWeight:800}}>PAID</span></div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:8,background:'#f8fafc',padding:12,borderRadius:8,marginTop:14,fontSize:13}}><div><b>Receipt No.</b><br/>{p.receiptNo}</div><div><b>Date</b><br/>{p.paymentDate}</div><div><b>Session</b><br/>{p.academicYear||year}</div></div><h4 style={{margin:'16px 0 8px',color:'#1e3a8a'}}>Student Details</h4><div style={{fontSize:14,lineHeight:1.8}}><b>{p.studentName}</b><br/>Admission No: {p.admissionNo||'—'} · Class: {p.className||'—'}</div><h4 style={{margin:'14px 0 8px',color:'#1e3a8a'}}>Payment Details</h4><div style={{width:'100%',overflow:'hidden'}}><div style={{fontSize:12}}>{renderTable(['Fee Description','Month(s)','Payment Mode','Amount'],receiptItems(p).map(x=>[x.feeType,x.months||'—',p.paymentMode,money(x.amount)]))}</div></div><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',background:'#eff6ff',padding:14,borderRadius:8,marginTop:12}}><b>Amount Received</b><strong style={{fontSize:24,color:'#1e3a8a'}}> {money(receiptTotal(p))}</strong></div>{includeRemainingFees&&<div style={{marginTop:12}}><h4 style={{color:'#1e3a8a',marginBottom:6}}>Remaining Fee Details</h4>{receiptRemaining(p).groups.map(g=><div style={{padding:'5px 0',borderBottom:'1px solid #e2e8f0',fontSize:13}}><div style={{display:'flex',justifyContent:'space-between',gap:8}}><b>{g.type}</b><b>{money(g.amount)}</b></div><div style={{fontSize:12,color:'#64748b',marginTop:2}}>{g.months.map(x=>`${x.month} ${money(x.amount)}`).join(' · ')}</div></div>)}{receiptRemaining(p).discountApplied>0&&<div style={{display:'flex',justifyContent:'space-between',marginTop:8,color:'#15803d'}}><b>Discount / Scholarship</b><b>-{money(receiptRemaining(p).discountApplied)}</b></div>}<div style={{display:'flex',justifyContent:'space-between',marginTop:8,fontWeight:800}}>Total Remaining <span>{money(receiptRemaining(p).grand)}</span></div></div>}{p.notes&&<p style={{fontSize:13,color:'#475569'}}>Notes: {p.notes}</p>}<label style={{display:'flex',alignItems:'center',gap:8,marginTop:16,padding:10,background:'#f8fafc',borderRadius:8,fontWeight:700}}><input type="checkbox" checked={includeRemainingFees} onChange={e=>setIncludeRemainingFees(e.target.checked)}/> Parents को Remaining Fees भी भेजें (बकाया फीस शामिल करें)</label><div style={{fontSize:12,color:'#64748b',marginTop:4}}>OFF: Parents को केवल जमा फीस जाएगी। ON: जमा फीस के साथ वर्तमान बाकी फीस और महीनों का विवरण भी जाएगा। यह विकल्प Share, Send, PDF, Print और Copy सभी पर लागू है।</div><div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:14}}>{(!isTeacher||teacherFeeCan('Export',p.className)||teacherFeeCan('Print',p.className))&&<button style={secondary} onClick={()=>receiptPrint(p,includeRemainingFees)}>Download PDF</button>}{(!isTeacher||teacherFeeCan('Print',p.className))&&<button style={secondary} onClick={()=>receiptPrint(p,includeRemainingFees)}>Print</button>}<button style={secondary} onClick={()=>shareReceipt(p,includeRemainingFees)}>Share with Parents</button><button style={secondary} onClick={()=>copyReceipt(p,includeRemainingFees)}>Copy for Parents</button></div></div>;
 const savePayment=async e=>{
  e.preventDefault();
  if(isTeacher){setError('Fee payment entry is available only in School Admin → Finance Management → Fee Collection.');return;}
  if(paymentSavingRef.current)return;
  if(!schoolId||!collectionClass)return setError('Select a class first.');
  if(!selectedStudent)return setError('Select a student from the selected class.');
  const n=Number(amount);
  if(!(n>0))return setError('Enter a valid amount.');
  if(feeType==='Monthly Van Fee'&&!studentHasVan(selectedStudent))return setError('This student has no transport service in Admission Form.');
  if(monthlyFeeType&&!months.length)return setError('Select at least one eligible unpaid month.');
  if(monthlyFeeType&&months.some(m=>!eligibleMonths.includes(m)))return setError('Selected month is outside the fee period.');
  if(months.some(m=>paidMonths.includes(m)))return setError('A selected month is already paid.');
  if(includeVanTogether){
   if(feeType!=='Monthly School Fee')return setError('Choose Monthly School Fee to collect School Fee and Van Fee together.');
   if(!studentHasVan(selectedStudent))return setError('This student has no transport service in Admission Form.');
   if(!vanMonths.length)return setError('Select Van Fee month(s), or turn off combined collection.');
   if(vanMonths.some(m=>!eligibleVanMonths.includes(m)||vanPaidMonths.includes(m)))return setError('One or more selected Van Fee months are not eligible or already paid.');
  }
  paymentSavingRef.current=true;setPaymentSaving(true);
  try{
   setError('');
   // Refresh this school's payment records from Firestore before saving, so stale UI data cannot silently allow a repeated monthly payment.
   // Firestore Security Rules are not filters. A teacher cannot read every
   // payment in a school and then filter it in JavaScript. Keep the refresh
   // query constrained to the teacher's explicitly permitted classes, just
   // like the live feePayments listener above.
   const teacherAllowedClasses=Array.isArray(profile?.classes)
     ? profile.classes.filter(c=>Array.isArray(teacherPermissions.classAccess)
       ? teacherPermissions.classAccess.some(value=>normalizeClassKey(value)===normalizeClassKey(c))
       : true)
     : [];
   if(isTeacher&&!teacherAllowedClasses.includes(collectionClass)){
     throw new Error('This class is not included in your Fee Collection access. Please ask School Admin to check Class Access.');
   }
   const freshPaymentsQuery=isTeacher
     ? query(collection(db,'feePayments'),where('schoolId','==',schoolId),where('className','in',teacherAllowedClasses.slice(0,30)))
     : query(collection(db,'feePayments'),where('schoolId','==',schoolId));
   const freshSnapshot=await getDocs(freshPaymentsQuery);
   const freshPayments=freshSnapshot.docs.map(d=>({id:d.id,...d.data()})).filter(p=>p.status!=='cancelled'&&p.studentId===selectedStudent.id&&String(p.academicYear||'')===String(year));
   const itemsToCheck=[{feeType,months:months.join(', ')}];
   if(includeVanTogether)itemsToCheck.push({feeType:'Monthly Van Fee',months:vanMonths.join(', ')});
   for(const item of itemsToCheck){
    if(item.feeType!=='Monthly School Fee'&&item.feeType!=='Monthly Van Fee')continue;
    const alreadyPaid=new Set(freshPayments.filter(p=>p.feeType===item.feeType).flatMap(p=>String(p.months||'').split(',').map(x=>x.trim()).filter(Boolean)));
    const duplicateMonths=String(item.months||'').split(',').map(x=>x.trim()).filter(m=>m&&alreadyPaid.has(m));
    if(duplicateMonths.length)throw new Error(`${item.feeType}: ${duplicateMonths.join(', ')} already paid. Refresh the page and select unpaid months only.`);
   }
   const receiptNo=`R-${Date.now()}`;
   const savedPaymentDate=(paymentDate&&/^\d{4}-\d{2}-\d{2}$/.test(paymentDate))?paymentDate:todayLocal();
   const common={schoolId,studentId:selectedStudent.id,studentName:selectedStudent.name||'',admissionNo:selectedStudent.admissionNo||'',className:selectedStudent.className||'',paymentDate:savedPaymentDate,entryCreatedAt:new Date().toISOString(),academicYear:year,paymentMode:method,notes:notes.trim(),receiptNo,status:'paid',createdBy:profile?.displayName||profile?.email||''};
   const items=[{feeType,amount:n,months:months.join(', ')}];
   if(includeVanTogether)items.push({feeType:'Monthly Van Fee',amount:vanMonths.length*feeAmountFor(selectedStudent,'Monthly Van Fee'),months:vanMonths.join(', ')});
   const records=items.map(x=>({...common,...x}));
   const savedDocs=await Promise.all(records.map(record=>addDoc(collection(db,'feePayments'),{...record,createdAt:serverTimestamp()})));
   const receipt={...common,feeType:items.map(x=>x.feeType).join(' + '),months:'',amount:items.reduce((a,x)=>a+Number(x.amount||0),0),items,id:savedDocs[0].id};
   setViewReceipt(receipt);setIncludeRemainingFees(false);setIncludeVanTogether(false);setVanMonths([]);setAmount('');setMonths([]);setNotes('');
   setMessage(`Payment saved successfully. One combined receipt: ${receiptNo}`);
  }catch(e){setError(e.message);}
  finally{paymentSavingRef.current=false;setPaymentSaving(false);}
 };
 const paymentActor=profile?.displayName||profile?.email||'School Admin';
 const correctPayment=async p=>{
  if(isTeacher&&!teacherFeeCan('Edit',p?.className))return setError('Fee Collection Edit permission nahi hai.');
  if(!p?.id)return setError('Payment record ID not found.');
  const nextAmount=window.prompt(`Correct amount for ${p.receiptNo||'payment'} (current ₹${Number(p.amount||0)}):`,String(p.amount||0));
  if(nextAmount===null)return;
  const amountValue=Number(nextAmount);
  if(!(amountValue>0))return setError('Enter a valid amount greater than zero.');
  const nextMonths=window.prompt('Correct month(s), comma separated. Leave blank if not applicable:',p.months||'');
  if(nextMonths===null)return;
  const reason=window.prompt('Reason for correction (required):','Wrong amount / month entered');
  if(!reason?.trim())return setError('Correction reason is required.');
  if(!window.confirm(`Confirm correction?\nOld amount: ₹${Number(p.amount||0)}\nNew amount: ₹${amountValue}\nThis will be saved in audit history.`))return;
  try{
   await addDoc(collection(db,'feePaymentAudit'),{schoolId,className:p.className||'',actorUid:userId||'',action:'EDIT',paymentId:p.id,receiptNo:p.receiptNo||'',studentId:p.studentId||'',studentName:p.studentName||'',before:{amount:Number(p.amount||0),months:p.months||'',feeType:p.feeType||'',paymentDate:p.paymentDate||'',paymentMode:p.paymentMode||''},after:{amount:amountValue,months:nextMonths.trim(),feeType:p.feeType||'',paymentDate:p.paymentDate||'',paymentMode:p.paymentMode||''},reason:reason.trim(),changedBy:paymentActor,changedAt:serverTimestamp()});
   await updateDoc(doc(db,'feePayments',p.id),{amount:amountValue,months:nextMonths.trim(),corrected:true,correctedAt:serverTimestamp(),correctedBy:paymentActor,correctionReason:reason.trim()});
   setMessage('Payment corrected. Original values are saved in audit history.');
  }catch(e){setError(`Correction failed: ${e.message}`);}
 };
 const cancelPayment=async p=>{
  if(isTeacher&&!teacherFeeCan('Delete',p?.className))return setError('Fee Collection Delete permission nahi hai.');
  if(!p?.id)return setError('Payment record ID not found.');
  const reason=window.prompt('Cancellation reason (required):','Wrong payment entry');
  if(!reason?.trim())return setError('Cancellation reason is required.');
  if(!window.confirm(`Cancel payment ${p.receiptNo||''} of ₹${Number(p.amount||0)}? It will no longer count as paid.`))return;
  try{
   await addDoc(collection(db,'feePaymentAudit'),{schoolId,className:p.className||'',actorUid:userId||'',action:'CANCEL',paymentId:p.id,receiptNo:p.receiptNo||'',studentId:p.studentId||'',studentName:p.studentName||'',before:{amount:Number(p.amount||0),months:p.months||'',status:p.status||'paid'},reason:reason.trim(),changedBy:paymentActor,changedAt:serverTimestamp()});
   await updateDoc(doc(db,'feePayments',p.id),{status:'cancelled',cancelledAt:serverTimestamp(),cancelledBy:paymentActor,cancellationReason:reason.trim()});
   setMessage('Payment cancelled. It will be excluded from paid totals.');
  }catch(e){setError(`Cancellation failed: ${e.message}`);}
 };
 const addRefund=async p=>{
  if(isTeacher&&!teacherFeeCan('Add',p?.className))return setError('Fee Collection Add permission nahi hai.');
  const refundText=window.prompt(`Refund amount (max ₹${Number(p.amount||0)}):`,'');
  if(refundText===null)return;
  const refundAmount=Number(refundText);
  if(!(refundAmount>0)||refundAmount>Number(p.amount||0))return setError('Enter a valid refund amount not exceeding the payment amount.');
  const reason=window.prompt('Refund reason (required):','Fee refunded to parent');
  if(!reason?.trim())return setError('Refund reason is required.');
  if(!window.confirm(`Record refund of ₹${refundAmount}? This will reduce net paid amount.`))return;
  try{
   await addDoc(collection(db,'feePaymentAudit'),{schoolId,className:p.className||'',actorUid:userId||'',action:'REFUND',paymentId:p.id,receiptNo:p.receiptNo||'',studentId:p.studentId||'',studentName:p.studentName||'',refundAmount,reason:reason.trim(),changedBy:paymentActor,changedAt:serverTimestamp()});
   await addDoc(collection(db,'feePayments'),{schoolId,studentId:p.studentId,studentName:p.studentName||'',admissionNo:p.admissionNo||'',className:p.className||'',paymentDate:todayLocal(),entryCreatedAt:new Date().toISOString(),academicYear:p.academicYear||year,paymentMode:'Refund',feeType:`Refund - ${p.feeType||'Fee'}`,amount:-refundAmount,months:p.months||'',receiptNo:`RF-${Date.now()}`,status:'paid',refundForPaymentId:p.id,notes:reason.trim(),createdBy:paymentActor,createdAt:serverTimestamp()});
   setMessage('Refund entry saved. Net paid total has been reduced.');
  }catch(e){setError(`Refund failed: ${e.message}`);}
 };
 const classOrder=['Nursery','LKG','UKG',...Array.from({length:10},(_,i)=>String(i+1))];
 const nextClassOf=c=>{const i=classOrder.indexOf(String(c||'').trim());return i>=0&&i<classOrder.length-1?classOrder[i+1]:i===classOrder.length-1?'Passed Out':c;};
 const currentSessionStart=Number(String(year).slice(0,4))||2026;
 const suggestedNextSession=`${currentSessionStart+1}-${String(currentSessionStart+2).slice(-2)}`;
 const activeForPromotion=students.filter(st=>isFinanceActiveStudent(st)&&classOrder.includes(String(st.className||'').trim())&&String(st.sessionPromotion?.to||'')!==newSession);
 const routeNames=[...new Set(students.map(st=>st.feeConfig?.vanRoute||st.vanRoute).filter(Boolean))].sort();
 const writeInChunks=async operations=>{for(let i=0;i<operations.length;i+=400){const batch=writeBatch(db);operations.slice(i,i+400).forEach(op=>op(batch));await batch.commit();}};
 const createNextSession=async()=>{
  if(!/^\d{4}-\d{2}$/.test(newSession)||Number(newSession.slice(0,4))<=currentSessionStart)return setError('Enter a valid next session, for example 2027-28.');
  if(!window.confirm(`Create ${newSession} and promote ${activeForPromotion.length} students? Class 10 students will be marked Passed Out. Old session records will be kept.`))return;
  setSessionBusy(true);setError('');setMessage('');
  try{
   const oldStructures=structures.filter(x=>x.academicYear===year);
   const newStructures=structures.filter(x=>x.academicYear===newSession);
   const ops=[];
   const sessionKey=`${schoolId}_${newSession}`.replace(/[^a-zA-Z0-9_-]/g,'_');
   const sessionRef=doc(db,'academicSessions',sessionKey);
   const existing=await getDoc(sessionRef);
   if(existing.exists())throw new Error('This academic session already exists. Do not create it twice.');
   oldStructures.forEach(old=>{
    if(!newStructures.some(x=>x.className===old.className)){
     const id=`${schoolId}_${newSession}_${old.className}`.replace(/[^a-zA-Z0-9_-]/g,'_');
     ops.push(batch=>batch.set(doc(db,'feeStructures',id),{schoolId,className:old.className,monthlyFee:Number(old.monthlyFee||0),admissionFee:Number(old.admissionFee||0),vanFee:Number(old.vanFee||0),renewalFee:Number(old.renewalFee||0),examFee:Number(old.examFee||0),otherFee:Number(old.otherFee||0),academicYear:newSession,createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
    }
   });
   activeForPromotion.forEach(st=>{
    const promoted=nextClassOf(st.className);
    const oldConfig=st.feeConfig||{};
    const route=oldConfig.vanRoute||st.vanRoute||'';
    const matchingOld=oldStructures.find(x=>x.className===promoted)||oldStructures.find(x=>x.className===st.className);
    const newConfig={...oldConfig,academicYear:newSession,monthlySchoolFee:Number(matchingOld?.monthlyFee??oldConfig.monthlySchoolFee??st.monthlySchoolFee??0),monthlyVanFee:Number(oldConfig.monthlyVanFee??st.monthlyVanFee??matchingOld?.vanFee??0),vanRoute:route};
    const isPassed=promoted==='Passed Out';
    const historyId=`${schoolId}_${st.id}_${year}`.replace(/[^a-zA-Z0-9_-]/g,'_');
    ops.push(batch=>batch.set(doc(db,'studentSessionHistory',historyId),{schoolId,studentId:st.id,studentName:st.name||'',admissionNo:st.admissionNo||'',className:st.className||'',academicYear:year,feeConfig:oldConfig,vanRoute:route,createdAt:serverTimestamp()}));
    ops.push(batch=>batch.update(doc(db,'students',st.id),{className:promoted,passedOut:isPassed,status:isPassed?'Passed Out':'Active',academicYear:newSession,feeConfig:{...newConfig,academicYear:newSession},sessionPromotion:{from:year,to:newSession,fromClass:st.className||'',toClass:promoted,at:serverTimestamp()}}));
   });
   ops.push(batch=>batch.set(sessionRef,{schoolId,academicYear:newSession,previousSession:year,status:'Active',createdAt:serverTimestamp(),promotedCount:activeForPromotion.length,passedOutCount:activeForPromotion.filter(st=>String(st.className)==='10').length}));
   await writeInChunks(ops);
   setMessage(`${newSession} created. ${activeForPromotion.length} students promoted; Class 10 moved to Passed Out. Old session history retained.`);
   setYear(newSession);setPromotionPreview(false);
  }catch(e){setError(e.message||'Session creation failed.');}
  finally{setSessionBusy(false);}
 };
 const bulkUpdateClassFee=async e=>{
  e.preventDefault();if(year!==`${new Date().getFullYear()}-${String(new Date().getFullYear()+1).slice(-2)}`&&year!==suggestedNextSession)return setError('Bulk fee updates are allowed only for the current or next academic session. Old sessions are protected.');if(!feeUpdateClass||bulkSchoolFee===''||Number(bulkSchoolFee)<0)return setError('Select a class and enter the new monthly fee.');
  const targets=students.filter(st=>String(st.className||'').trim()===feeUpdateClass&&isFinanceActiveStudent(st));
  if(!window.confirm(`Update Monthly School Fee for ${targets.length} students in Class ${feeUpdateClass} to ${money(bulkSchoolFee)} for ${year}? Previous session records will not be changed.`))return;
  setSessionBusy(true);setError('');
  try{
   const old=structures.find(x=>x.className===feeUpdateClass&&x.academicYear===year);
   const data={schoolId,className:feeUpdateClass,monthlyFee:Number(bulkSchoolFee),admissionFee:Number(old?.admissionFee||0),vanFee:Number(old?.vanFee||0),renewalFee:Number(old?.renewalFee||0),examFee:Number(old?.examFee||0),otherFee:Number(old?.otherFee||0),academicYear:year,updatedAt:serverTimestamp()};
   if(old)await updateDoc(doc(db,'feeStructures',old.id),data);else await addDoc(collection(db,'feeStructures'),{...data,createdAt:serverTimestamp()});
   const eligible=targets.filter(st=>String(st.feeConfig?.academicYear||st.academicYear||'')===year);const ops=eligible.map(st=>batch=>{const cfg=st.feeConfig||{};batch.update(doc(db,'students',st.id),{feeConfig:{...cfg,monthlySchoolFee:Number(bulkSchoolFee)}});});
   await writeInChunks(ops);setMessage(`Class ${feeUpdateClass}: fee structure saved for ${year}; ${eligible.length} matching student fee records updated. If this is a new session, run promotion first, then apply the bulk update.`);setBulkSchoolFee('');
  }catch(e){setError(e.message||'Class fee update failed.');}finally{setSessionBusy(false);}
 };
 const bulkUpdateRouteFee=async e=>{
  e.preventDefault();if(year!==`${new Date().getFullYear()}-${String(new Date().getFullYear()+1).slice(-2)}`&&year!==suggestedNextSession)return setError('Bulk fee updates are allowed only for the current or next academic session. Old sessions are protected.');if(!feeUpdateRoute||bulkVanFee===''||Number(bulkVanFee)<0)return setError('Select a route and enter the new van fee.');
  const targets=students.filter(st=>(st.feeConfig?.vanRoute||st.vanRoute)===feeUpdateRoute&&(st.feeConfig?.transportOpted===true||st.feeConfig?.transportOpted==='Yes'||st.transportOpted===true||st.transportOpted==='Yes')&&isFinanceActiveStudent(st)&&String(st.feeConfig?.academicYear||st.academicYear||'')===year);
  if(!window.confirm(`Update Van Fee for ${targets.length} students on route ${feeUpdateRoute} to ${money(bulkVanFee)} per month for ${year}? Previous session records will not be changed.`))return;
  setSessionBusy(true);setError('');
  try{
   const ops=targets.map(st=>batch=>{const cfg=st.feeConfig||{};batch.update(doc(db,'students',st.id),{feeConfig:{...cfg,academicYear:year,monthlyVanFee:Number(bulkVanFee)}});});
   await writeInChunks(ops);setMessage(`Route ${feeUpdateRoute}: ${targets.length} students updated for ${year}.`);setBulkVanFee('');
  }catch(e){setError(e.message||'Route fee update failed.');}finally{setSessionBusy(false);}
 };
 const saveStructure=async e=>{e.preventDefault();if(!schoolId||!className)return setError('Select class.');try{const old=structures.find(x=>x.className===className&&x.academicYear===year);const data={schoolId,className,monthlyFee:Number(monthlyFee||0),admissionFee:Number(admissionFee||0),vanFee:Number(vanFee||0),renewalFee:Number(renewalFee||0),examFee:Number(examFee||0),otherFee:Number(otherFee||0),academicYear:year,updatedAt:serverTimestamp()};if(old)await updateDoc(doc(db,'feeStructures',old.id),data);else await addDoc(collection(db,'feeStructures'),{...data,createdAt:serverTimestamp()});setMessage('Fee structure saved.');}catch(e){setError(e.message);}};
 const addExpenseDraft=()=>setExpenseDrafts(old=>[...old,{title:'',amount:'',category:'Other'}]);
 const updateExpenseDraft=(i,key,value)=>setExpenseDrafts(old=>old.map((x,n)=>n===i?{...x,[key]:value}:x));
 const removeExpenseDraft=i=>setExpenseDrafts(old=>old.length===1?[{title:'',amount:'',category:'Other'}]:old.filter((_,n)=>n!==i));
 const saveExpense=async e=>{e.preventDefault();const valid=expenseDrafts.filter(x=>x.title.trim()&&Number(x.amount)>0);if(!valid.length)return setError('At least one expense with name and valid amount is required.');if(valid.length!==expenseDrafts.length)return setError('Please complete or remove every empty expense row.');try{const batchReceipt=`EXB-${Date.now()}`;const saved=[];for(let i=0;i<valid.length;i++){const x=valid[i],receiptNo=`EX-${Date.now()}-${i+1}`;const ref=await addDoc(collection(db,'schoolExpenses'),{schoolId,title:x.title.trim(),category:x.category||'Other',amount:Number(x.amount),expenseDate,academicYear:year,receiptNo,batchReceipt,status:'active',createdBy:profile?.displayName||profile?.email||'School Admin',createdAt:serverTimestamp()});saved.push({id:ref.id,...x,amount:Number(x.amount),receiptNo,batchReceipt,expenseDate});}setExpenseDrafts([{title:'',amount:'',category:'Other'}]);setMessage(`${saved.length} expense(s) saved. Individual receipts created. Batch receipt: ${batchReceipt}`);setExpenseSearch('');}catch(e){setError(e.message);}};
 const activeExpenses=expenses.filter(x=>x.status!=='cancelled');
 const expenseMatches=activeExpenses.filter(x=>{const q=expenseSearch.toLowerCase().trim();const matchText=!q||`${x.title||''} ${x.category||''} ${x.receiptNo||''} ${x.batchReceipt||''} ${x.amount||''} ${x.expenseDate||''}`.toLowerCase().includes(q);const d=String(x.expenseDate||'');const matchPeriod=expensePeriod==='All Time'||(expensePeriod==='Daily'&&d===expenseDay)||(expensePeriod==='Monthly'&&d.slice(0,7)===expenseMonth)||(expensePeriod==='Yearly'&&(expenseYear==='All Years'||(x.academicYear?String(x.academicYear)===expenseYear:d.slice(0,4)===String(expenseYear).slice(0,4))));return matchText&&matchPeriod;}).sort((a,b)=>String(b.expenseDate||'').localeCompare(String(a.expenseDate||'')));
 const expenseReceiptBody=x=>`<p><b>${schoolName||'School'}</b></p><p>Expense Receipt: ${x.receiptNo||'—'}</p><p>Date: ${x.expenseDate||'—'}</p><p>Expense: ${x.title||'—'} · Category: ${x.category||'Other'}</p><h2>Amount: ${money(x.amount)}</h2><p>Academic Session: ${x.academicYear||'—'}</p>`;
 const editExpense=async x=>{const title=window.prompt('Expense name:',x.title||'');if(title===null)return;const amountText=window.prompt('Correct amount:',String(x.amount||''));if(amountText===null)return;const amountValue=Number(amountText);if(!title.trim()||!(amountValue>0))return setError('Enter a valid expense name and amount.');const reason=window.prompt('Reason for correction (required):','Wrong expense details');if(!reason?.trim())return setError('Correction reason is required.');if(!window.confirm(`Save correction? Old: ${money(x.amount)} · New: ${money(amountValue)}`))return;try{await addDoc(collection(db,'schoolExpenseAudit'),{schoolId,expenseId:x.id,receiptNo:x.receiptNo||'',action:'EDIT',before:{title:x.title,amount:Number(x.amount||0)},after:{title:title.trim(),amount:amountValue},reason:reason.trim(),changedBy:profile?.displayName||profile?.email||'School Admin',changedAt:serverTimestamp()});await updateDoc(doc(db,'schoolExpenses',x.id),{title:title.trim(),amount:amountValue,corrected:true,correctionReason:reason.trim(),updatedAt:serverTimestamp()});setMessage('Expense corrected. Old values are saved in audit history.');}catch(err){setError(`Expense correction failed: ${err.message}`);}};
 const cancelExpense=async x=>{const reason=window.prompt('Cancellation reason (required):','Wrong expense entry');if(!reason?.trim())return;if(!window.confirm(`Cancel ${x.receiptNo||'expense'} for ${money(x.amount)}?`))return;try{await addDoc(collection(db,'schoolExpenseAudit'),{schoolId,expenseId:x.id,receiptNo:x.receiptNo||'',action:'CANCEL',before:{title:x.title,amount:Number(x.amount||0)},reason:reason.trim(),changedBy:profile?.displayName||profile?.email||'School Admin',changedAt:serverTimestamp()});await updateDoc(doc(db,'schoolExpenses',x.id),{status:'cancelled',cancelledAt:serverTimestamp(),cancellationReason:reason.trim()});setMessage('Expense cancelled. It is excluded from totals.');}catch(err){setError(`Expense cancellation failed: ${err.message}`);}};
 const saveDiscount=async e=>{e.preventDefault();const st=students.find(s=>s.id===discountStudent);const value=Number(discountAmount);if(!st)return setError('Select student.');if(!(value>0))return setError('Enter a valid discount amount.');if(!discountReason.trim())return setError('Please enter a reason for the discount.');try{await addDoc(collection(db,'feeDiscounts'),{schoolId,studentId:st.id,studentName:st.name||'',admissionNo:st.admissionNo||'',className:st.className||'',amount:value,reason:discountReason.trim(),academicYear:year,createdAt:serverTimestamp()});setMessage('Discount saved.');setDiscountAmount('');setDiscountReason('');}catch(e){setError(e.message);}};
 const duesStudentText=(st,detail,monthly,session)=>{
  const lines=[schoolName||'School Manager Pro','FEE DUES STATEMENT',`Student: ${st.name||'—'}`,`Class: ${st.className||'—'}`,`Father: ${st.fatherName||'—'}`,`Mobile: ${st.phone||st.whatsapp||'—'}`,`Academic Session: ${session}`,'MONTH-WISE FEE STATUS'];
  monthly.forEach(r=>lines.push(`${r.month} | ${r.feeName} | ${r.status||'—'} | ${r.paymentDate||'—'}`));
  lines.push('ANNUAL / ONE-TIME PENDING FEES');
  detail.lines.filter(x=>x.month==='Annual / One-time').forEach(x=>lines.push(`${x.type}: ${money(x.amount)}`));
  lines.push('CATEGORY-WISE TOTAL PENDING');
  Object.entries(detail.totals||{}).forEach(([k,v])=>lines.push(`${k}: ${money(v)}`));
  if(detail.discountApplied>0)lines.push(`DISCOUNT / SCHOLARSHIP: -${money(detail.discountApplied)}`);
  lines.push(`GROSS PENDING: ${money(detail.gross??detail.grand)}`);
  lines.push(`GRAND TOTAL DUE: ${money(detail.grand)}`);
  return lines.join('\\n');
 };
 const duesStudentHtml=(st,detail,monthly,session)=>{
  const esc=escapeHtml;
  const sessionPayments=activePayments.filter(p=>p.studentId===st.id&&paymentBelongsToSession(p,session));
  const paidByCategory=[
   ['School Fee',sessionPayments.filter(p=>String(p.feeType||'').toLowerCase().includes('school fee')).reduce((a,p)=>a+Number(p.amount||0),0)],
   ['Van Fee',sessionPayments.filter(p=>String(p.feeType||'').toLowerCase().includes('van fee')).reduce((a,p)=>a+Number(p.amount||0),0)],
   ['Exam Fee',sessionPayments.filter(p=>p.feeType==='Exam Fee').reduce((a,p)=>a+Number(p.amount||0),0)],
   ['Renewal Fee',sessionPayments.filter(p=>p.feeType==='Renewal Fee').reduce((a,p)=>a+Number(p.amount||0),0)],
   ['Admission Fee',sessionPayments.filter(p=>p.feeType==='Admission Fee').reduce((a,p)=>a+Number(p.amount||0),0)]
  ];
  const totalPaid=paidByCategory.reduce((a,x)=>a+x[1],0);
  const pendingEntries=Object.entries(detail.totals||{});
  const statusClass=status=>status==='Paid'?'paid':status==='Unpaid'?'unpaid':'upcoming';
  const monthRows=monthly.map(r=>`<tr class="${statusClass(r.status)}"><td>${esc(r.month)}</td><td>${esc(r.feeName)}</td><td><span class="status ${statusClass(r.status)}">${r.status==='Paid'?'✓ Paid':r.status==='Unpaid'?'✕ Unpaid':'◷ Upcoming'}</span></td><td>${esc(r.paymentDate||'—')}</td></tr>`).join('');
  const paidCards=paidByCategory.map(([name,value])=>`<div class="metric"><b>${esc(name)}</b><strong>${money(value)}</strong></div>`).join('');
  const pendingCards=pendingEntries.map(([name,value])=>`<div class="metric"><b>${esc(name)}</b><strong>${money(value)}</strong></div>`).join('');
  return `<h2>FEE DUES STATEMENT</h2><div class="meta"><b>Student:</b> ${esc(st.name)} &nbsp; <b>Class:</b> ${esc(st.className)}<br/><b>Father:</b> ${esc(st.fatherName||'—')} &nbsp; <b>Mobile:</b> ${esc(st.phone||st.whatsapp||'—')}<br/><b>Academic Session:</b> ${esc(session)}<br/><b>PDF Generated On:</b> ${new Date().toLocaleDateString('en-IN')}</div><h3>Month-wise Fee Status</h3><table><thead><tr><th>Month</th><th>Fee Name</th><th>Status</th><th>Payment Date</th></tr></thead><tbody>${monthRows}</tbody></table><h3>Category-wise Total Paid (Till Date)</h3><div class="metrics paid-metrics">${paidCards}<div class="metric total-paid"><b>Total Fees Paid</b><strong>${money(totalPaid)}</strong></div></div><h3>Annual / One-time Fee Status</h3><table><thead><tr><th>Fee Name</th><th>Status</th><th>Payment Date</th><th>Pending Amount</th></tr></thead><tbody>${(detail.oneTimeDetails||[]).map(x=>`<tr class="${x.status==='Paid'?'paid':x.status==='Unpaid'?'unpaid':'upcoming'}"><td>${esc(x.type)}</td><td><span class="status ${x.status==='Paid'?'paid':'unpaid'}">${esc(x.status)}</span></td><td>${esc(x.paymentDates.length?x.paymentDates.join(', '):'—')}</td><td>${money(x.due)}</td></tr>`).join('')}</tbody></table><h3>Category-wise Total Pending</h3><div class="metrics pending-metrics">${pendingCards}<div class="metric total-pending"><b>Total Pending</b><strong>${money(detail.gross??detail.grand)}</strong></div></div>${detail.discountApplied>0?`<div class="total discount"><b>Discount / Scholarship</b><strong>-${money(detail.discountApplied)}</strong></div>`:''}<div class="total grand"><b>Grand Total Due</b><strong>${money(detail.grand)}</strong></div><div class="legend"><span class="legend-paid">✓ Paid</span> Fee deposited <span class="legend-unpaid">✕ Unpaid</span> Past month, not deposited <span class="legend-upcoming">◷ Upcoming</span> Future month, not due yet</div>`;
 };
 const duesPrint=(st,detail,monthly,session)=>{
  const w=window.open('','_blank');if(!w){alert('Please allow pop-ups to print or save PDF.');return;}
  w.document.write(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fee Dues ${escapeHtml(st.name)}</title><style>
  *{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#111;background:#eef2f7}.toolbar{position:sticky;top:0;background:#172554;color:white;padding:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px}.toolbar button,.toolbar select{padding:8px;border:0;border-radius:6px}.sheet{width:210mm;margin:14px auto;background:#fff;padding:7mm;box-shadow:0 2px 14px #0002}.report{border:1.3px solid #1e3a8a;border-radius:8px;padding:5mm}.meta{font-size:10px;background:#f8fafc;padding:7px;line-height:1.7}h1{font-size:19px;color:#1e3a8a;margin:0 0 4px}h2{font-size:13px;color:#1e3a8a;margin:8px 0}h3{font-size:11px;color:#1e3a8a;margin:8px 0 4px}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9px;margin:4px 0}th,td{border:1px solid #cbd5e1;padding:4px;overflow-wrap:anywhere;text-align:left}th{background:#eff6ff}.paid td{background:#ecfdf5}.unpaid td{background:#fef2f2}.upcoming td{background:#eff6ff}.status{display:inline-block;padding:2px 7px;border-radius:10px;font-weight:700;white-space:nowrap}.status.paid,.legend-paid{background:#dcfce7;color:#166534}.status.unpaid,.legend-unpaid{background:#fee2e2;color:#b91c1c}.status.upcoming,.legend-upcoming{background:#dbeafe;color:#1d4ed8}.metrics{display:flex;gap:4px;flex-wrap:nowrap;margin:4px 0 8px}.metric{flex:1;min-width:0;text-align:center;padding:7px 3px;border:1px solid #cbd5e1;border-radius:5px;font-size:9px;display:flex;flex-direction:column;gap:4px}.metric strong{font-size:12px}.paid-metrics .metric{background:#f0fdf4}.pending-metrics .metric{background:#fff7f7}.metric.total-paid{background:#15803d;color:white}.metric.total-pending{background:#b91c1c;color:white}.discount{background:#fff1f2}.grand{background:#fee2e2}.legend{margin-top:8px;padding:7px;background:#eff6ff;font-size:9px;display:flex;gap:6px;justify-content:space-around;flex-wrap:wrap}.total{display:flex;justify-content:space-between;background:#fff1f2;padding:8px;margin-top:8px;font-size:12px}.total strong{color:#be123c;font-size:16px}@page{size:A4 portrait;margin:5mm}@media print{body{background:white}.toolbar{display:none!important}.sheet{width:auto;margin:0;padding:0;box-shadow:none}.report{break-inside:avoid;page-break-inside:avoid}}@media(max-width:800px){.sheet{width:100%;margin:0;padding:10px}}</style></head><body><div class="toolbar"><b>Page Setup</b><label>Paper <select id="paper"><option>A4</option><option>Letter</option></select></label><label>Size <select id="scale"><option>100</option><option>90</option><option>80</option><option>70</option><option>60</option><option>50</option><option>45</option><option>40</option></select></label><button id="fit">Fit on One Page</button><button id="print">Print / Save PDF</button></div><div class="sheet"><div class="report" id="report"><h1>${escapeHtml(schoolName||'School Manager Pro')}</h1>${duesStudentHtml(st,detail,monthly,session)}</div></div><script>const r=document.getElementById('report'),sc=document.getElementById('scale'),paper=document.getElementById('paper');paper.onchange=()=>{const st=document.querySelector('style');st.textContent=st.textContent.replace(/@page\\\\{size:[^;]+;/,'@page{size:'+paper.value+' portrait;')};document.getElementById('fit').onclick=()=>{let ratio=Math.min(1,(paper.value==='A4'?1000:920)/r.offsetHeight);let pct=Math.max(40,Math.floor(ratio*100));sc.value=String([100,90,80,70,60,50,45,40].reduce((a,b)=>Math.abs(b-pct)<Math.abs(a-pct)?b:a,40));r.style.zoom=Number(sc.value)/100};sc.onchange=()=>r.style.zoom=Number(sc.value)/100;document.getElementById('print').onclick=()=>window.print();window.onload=()=>document.getElementById('fit').click();</script></body></html>`);
  w.document.close();
 };
 const ledgerYears=[...new Set([year,...activePayments.map(p=>p.academicYear).filter(Boolean),...structures.map(x=>x.academicYear).filter(Boolean)])].sort((a,b)=>String(b).localeCompare(String(a)));
 const ledgerStudent=students.find(s=>s.id===ledgerStudentId);
 const ledgerCandidates=activeStudents.filter(st=>(ledgerClass==='All Classes'||String(st.className||'')===ledgerClass)&&`${st.name||''} ${st.admissionNo||''} ${st.rollNo||''} ${st.rollNumber||''} ${st.fatherName||''} ${st.phone||''} ${st.whatsapp||''} ${st.penNumber||''} ${st.aadhaarLast4||String(st.aadhaar||'').slice(-4)}`.toLowerCase().includes(ledgerSearch.toLowerCase().trim()));
 const ledgerPayments=ledgerStudent?activePayments.filter(p=>p.studentId===ledgerStudent.id&&p.academicYear===year).sort((a,b)=>String(b.paymentDate||'').localeCompare(String(a.paymentDate||''))):[];
 const ledgerAllPayments=ledgerStudent?activePayments.filter(p=>p.studentId===ledgerStudent.id).sort((a,b)=>String(b.paymentDate||'').localeCompare(String(a.paymentDate||''))):[];
 const ledgerDue=ledgerStudent?feeDueDetails(ledgerStudent,year):null;
 const ledgerMonthlyStatus=ledgerStudent&&!ledgerDue?.missingStructure?(()=>{const saved=ledgerStudent.feeConfig||{};const matchesSaved=String(saved.academicYear||ledgerStudent.academicYear||'')===String(year);const structure=structures.find(x=>x.className===ledgerStudent.className&&x.academicYear===year);const source=matchesSaved?{monthlyFee:saved.monthlySchoolFee,vanFee:(saved.transportOpted===true||saved.transportOpted==='Yes'||ledgerStudent.transportOpted===true||ledgerStudent.transportOpted==='Yes')?(saved.monthlyVanFee??structure?.vanFee):0}:structure;if(!source)return [];const dueMonths=new Set(monthsDueThrough(year,ledgerStudent));const schoolPaid=new Set(paidMonthsFor(ledgerStudent.id,'Monthly School Fee',year));const vanPaid=new Set(paidMonthsFor(ledgerStudent.id,'Monthly Van Fee',year));const dateForMonth=(type,month)=>{const payment=paymentForMonth(ledgerStudent.id,type,year,month);return payment?paymentDateValue(payment)||'—':'—';};const vanStart=vanStartMonthFor(ledgerStudent);const out=[];monthNames.forEach(month=>{const schoolRate=Number(source.monthlyFee||0);if(schoolRate>0){const status=schoolPaid.has(month)?'Paid':dueMonths.has(month)?'Remaining':'';out.push({month,feeName:'Monthly School Fee',status,amount:status==='Remaining'?schoolRate:0,paymentDate:status==='Paid'?dateForMonth('Monthly School Fee',month):'—'});}const vanRate=Number(source.vanFee||0);if(vanRate>0&&monthIndex(month)>=monthIndex(vanStart)){const status=vanPaid.has(month)?'Paid':dueMonths.has(month)?'Remaining':'';out.push({month,feeName:'Monthly Van Fee',status,amount:status==='Remaining'?vanRate:0,paymentDate:status==='Paid'?dateForMonth('Monthly Van Fee',month):'—'});}});return out;})():[];
 const ledgerText=()=>{if(!ledgerStudent)return '';const lines=[schoolName||'School Manager Pro','STUDENT LEDGER',`Student: ${ledgerStudent.name||'—'}`,`Admission No: ${ledgerStudent.admissionNo||'—'}`,`Class: ${ledgerStudent.className||'—'}`,`Father: ${ledgerStudent.fatherName||'—'}`,`Mobile: ${ledgerStudent.phone||ledgerStudent.whatsapp||'—'}`,`Academic Session: ${year}`,`Total Paid This Session: ${money(ledgerPayments.reduce((a,p)=>a+Number(p.amount||0),0))}`,`Gross Pending: ${money(ledgerDue?.gross??ledgerDue?.grand??0)}`,`Discount / Scholarship: ${money(ledgerDue?.discountApplied||0)}`,`Remaining This Session: ${money(ledgerDue?.grand||0)}`,'MONTH-WISE STATUS'];ledgerMonthlyStatus.forEach(x=>lines.push(`${x.month} | ${x.feeName} | ${x.status||'—'} | ${x.paymentDate||'—'} | ${x.status==='Remaining'?money(x.amount):x.status==='Paid'?'Paid':'—'}`));lines.push('PAYMENT HISTORY');ledgerPayments.forEach(x=>lines.push(`${x.paymentDate||'—'} | ${x.feeType||'—'} | ${money(x.amount)} | ${x.paymentMode||'—'} | ${x.receiptNo||'—'}`));return lines.join('\n');};
 const ledgerShare=async()=>{const text=ledgerText();if(!text)return;if(navigator.share){try{await navigator.share({title:`Student Ledger - ${ledgerStudent.name}`,text});}catch(_){}}else{try{await navigator.clipboard.writeText(text);setMessage('Student Ledger copied. You can share it now.');}catch(_){setMessage('Sharing is not available in this browser.');}}};
 const ledgerCopy=async()=>{try{await navigator.clipboard.writeText(ledgerText());setMessage('Student Ledger copied successfully.');}catch(_){setMessage('Copy is not available in this browser.');}};
 const ledgerPrint=()=>{if(!ledgerStudent)return;const esc=escapeHtml;const history=ledgerPayments.map(p=>`<tr><td>${esc(p.paymentDate)}</td><td>${esc(p.feeType)}</td><td>${money(p.amount)}</td><td>${esc(p.paymentMode)}</td><td>${esc(p.receiptNo)}</td></tr>`).join('');const monthly=ledgerMonthlyStatus.map(x=>`<tr><td>${esc(x.month)}</td><td>${esc(x.feeName)}</td><td>${esc(x.status||'—')}</td><td>${esc(x.paymentDate||'—')}</td><td>${x.status==='Remaining'?money(x.amount):x.status==='Paid'?'Paid':'—'}</td></tr>`).join('');const body=`<div class="meta"><b>Student:</b> ${esc(ledgerStudent.name)} &nbsp; <b>Class:</b> ${esc(ledgerStudent.className)}<br><b>Admission No:</b> ${esc(ledgerStudent.admissionNo||'—')} &nbsp; <b>Father:</b> ${esc(ledgerStudent.fatherName||'—')}<br><b>Mobile:</b> ${esc(ledgerStudent.phone||ledgerStudent.whatsapp||'—')} &nbsp; <b>Session:</b> ${esc(year)}</div><div class="total"><span>Total Paid</span><b>${money(ledgerPayments.reduce((a,p)=>a+Number(p.amount||0),0))}</b><span>Gross Due</span><b>${money(ledgerDue?.gross??ledgerDue?.grand??0)}</b><span>Discount</span><b>-${money(ledgerDue?.discountApplied||0)}</b><span>Net Remaining</span><b>${money(ledgerDue?.grand||0)}</b></div><h3>Month-wise Fee Status</h3><table><tr><th>Month</th><th>Fee</th><th>Status</th><th>Payment Date</th><th>Amount</th></tr>${monthly}</table><h3>Payment History</h3><table><tr><th>Date</th><th>Fee Type</th><th>Amount</th><th>Mode</th><th>Receipt</th></tr>${history}</table>`;const w=window.open('','_blank');if(!w){alert('Please allow pop-ups to print or save PDF.');return;}w.document.write(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Student Ledger</title><style>*{box-sizing:border-box}body{margin:0;font-family:Arial;color:#111;background:#eef2f7}.toolbar{position:sticky;top:0;background:#172554;color:white;padding:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px}.toolbar button,.toolbar select{padding:8px;border:0;border-radius:6px}.sheet{width:210mm;margin:14px auto;background:white;padding:7mm}.report{border:1px solid #1e3a8a;border-radius:8px;padding:5mm}.meta{font-size:10px;background:#f8fafc;padding:7px;line-height:1.7}h1{font-size:19px;color:#1e3a8a;margin:0 0 5px}h3{font-size:11px;color:#1e3a8a;margin:9px 0 4px}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9px;margin:4px 0}th,td{border:1px solid #cbd5e1;padding:4px;overflow-wrap:anywhere;text-align:left}th{background:#eff6ff}.total{display:flex;justify-content:space-between;gap:8px;background:#eff6ff;padding:8px;margin-top:8px;font-size:11px}@page{size:A4 portrait;margin:5mm}@media print{body{background:white}.toolbar{display:none!important}.sheet{width:auto;margin:0;padding:0}.report{break-inside:avoid;page-break-inside:avoid}}@media(max-width:800px){.sheet{width:100%;margin:0;padding:10px}}</style></head><body><div class="toolbar"><b>Page Setup</b><label>Paper <select id="paper"><option>A4</option><option>Letter</option></select></label><label>Size <select id="scale"><option>100</option><option>90</option><option>80</option><option>70</option><option>60</option><option>50</option><option>45</option><option>40</option></select></label><button id="fit">Fit on One Page</button><button id="print">Print / Save PDF</button></div><div class="sheet"><div class="report" id="report"><h1>${esc(schoolName||'School Manager Pro')}</h1>${body}</div></div><script>const r=document.getElementById('report'),sc=document.getElementById('scale'),paper=document.getElementById('paper');paper.onchange=()=>{document.querySelector('style').textContent=document.querySelector('style').textContent.replace(/@page\\{size:[^;]+;/,'@page{size:'+paper.value+' portrait;')};document.getElementById('fit').onclick=()=>{let ratio=Math.min(1,(paper.value==='A4'?1000:920)/r.offsetHeight);let pct=Math.max(40,Math.floor(ratio*100));sc.value=String([100,90,80,70,60,50,45,40].reduce((a,b)=>Math.abs(b-pct)<Math.abs(a-pct)?b:a,40));r.style.zoom=Number(sc.value)/100};sc.onchange=()=>r.style.zoom=Number(sc.value)/100;document.getElementById('print').onclick=()=>window.print();window.onload=()=>document.getElementById('fit').click();</script></body></html>`);w.document.close();};
 const duesShare=async(st,detail,monthly,session)=>{const text=duesStudentText(st,detail,monthly,session);if(navigator.share){try{await navigator.share({title:`Fee Dues - ${st.name}`,text});}catch(_){}}else{try{await navigator.clipboard.writeText(text);setMessage('Fee Dues copied. You can paste and share with parents.');}catch(_){setMessage('Sharing is not available in this browser.');}}};
 const duesCopy=async(st,detail,monthly,session)=>{try{await navigator.clipboard.writeText(duesStudentText(st,detail,monthly,session));setMessage('Fee Dues copied successfully.');}catch(_){setMessage('Copy is not available on this browser.');}};
 const panelBody=()=>{
  if(active==='Fee Collection'){
   const feeSummary=selectedStudent?getStudentFeeSummary(selectedStudent):null;
   if(isTeacher)return <>
    <div style={{background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:10,padding:12,color:'#1e40af',fontSize:13}}><b>Fee Status – View Only</b><div>Fee payment entry is centralized. Teachers can only view fee status and payment history for classes assigned by School Admin. Payment collection, editing and deletion are available only to School Admin.</div></div>
    <div style={formGrid}>
     <label style={labelStyle}>Assigned Class<select style={inputStyle} value={collectionClass} onChange={e=>changeCollectionClass(e.target.value)}><option value="">Select Class</option>{collectionClasses.filter(c=>(Array.isArray(teacherPermissions.classAccess)?(profile?.classes||[]).filter(x=>teacherPermissions.classAccess.some(value=>normalizeClassKey(value)===normalizeClassKey(x))):(profile?.classes||[])).includes(c)).map(c=><option value={c} key={c}>{getClassLabel(c)}</option>)}</select></label>
     <label style={labelStyle}>Search Student<input style={inputStyle} value={studentSearch} disabled={!collectionClass} onChange={e=>{setStudentSearch(e.target.value);setStudentId('');}} placeholder="Name / Admission / Father / Mobile"/></label>
     <label style={labelStyle}>Select Student<select style={inputStyle} disabled={!collectionClass} value={studentId} onChange={e=>changeStudent(e.target.value)}><option value="">{collectionClass?'Select Student':'First select class'}</option>{searchableCollectionStudents.map(st=><option value={st.id} key={st.id}>{st.name} · {st.admissionNo||'—'}</option>)}</select></label>
    </div>
    {selectedStudent&&feeSummary?<div style={{border:'1px solid #cbd5e1',borderRadius:12,padding:14,margin:'14px 0',background:'#f8fafc'}}>
     <h3 style={{margin:'0 0 8px'}}>Student Fee Status</h3><div style={{fontSize:13,color:'#475569',lineHeight:1.7}}><b>{selectedStudent.name}</b> · Class {selectedStudent.className} · Admission No: {selectedStudent.admissionNo||'—'}<br/>Father: {selectedStudent.fatherName||'—'}</div>
     <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:9,marginTop:12}}>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>Previous Session Due</small><div style={{fontSize:18,fontWeight:800,color:'#b45309'}}>{money(feeSummary.previousDue)}</div></div>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>{year} Due</small><div style={{fontSize:18,fontWeight:800,color:'#b45309'}}>{money(feeSummary.currentDue)}</div></div>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>Total Monthly Fee Balance</small><div style={{fontSize:18,fontWeight:800,color:feeSummary.totalDue>0?'#b91c1c':'#15803d'}}>{money(feeSummary.totalDue)}</div></div>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>Total Fees Received</small><div style={{fontSize:18,fontWeight:800,color:'#166534'}}>{money(feeSummary.totalPaid)}</div></div>
     </div>
     <h4 style={{margin:'14px 0 6px'}}>Previous Fee Payments</h4>{renderTable(['Date','Session','Fee Type','Months','Received','Receipt No.','Receipt'],feeSummary.history.map(p=>[p.paymentDate,p.academicYear,p.feeType,p.months||'—',money(p.amount),p.receiptNo||'—',(!isTeacher||teacherFeeCan('Print',p.className)||teacherFeeCan('Export',p.className))?<button type="button" style={secondary} onClick={()=>setViewReceipt(p)}>Open / PDF</button>:'Not permitted']))}
    </div>:<p style={{color:'#64748b'}}>Select an assigned class and student to view fee details.</p>}
    {viewReceipt&&receiptCard(viewReceipt)}
   </>;
   return <>
    <form onSubmit={savePayment} style={formGrid}>
     <label style={labelStyle}>Class<select style={inputStyle} required value={collectionClass} onChange={e=>changeCollectionClass(e.target.value)}><option value="">Select Class</option>{collectionClasses.map(c=><option value={c} key={c}>{getClassLabel(c)}</option>)}</select></label>
     <label style={labelStyle}>Search Student<input style={inputStyle} value={studentSearch} disabled={!collectionClass} onChange={e=>{setStudentSearch(e.target.value);setStudentId('');setMonths([]);}} placeholder="Name / Roll No. / Admission / Father / Mobile / PEN"/></label>
     <label style={labelStyle}>Select Student<select style={inputStyle} required disabled={!collectionClass} value={studentId} onChange={e=>changeStudent(e.target.value)}><option value="">{collectionClass?'Select Student':'First Select Class'}</option>{searchableCollectionStudents.map(s=><option value={s.id} key={s.id}>{s.name} · Adm: {s.admissionNo||'—'} · Roll: {s.rollNo||s.rollNumber||'—'} · Father: {s.fatherName||'—'} · Mobile: {s.whatsapp||s.phone||'—'}</option>)}</select></label>
     <label style={labelStyle}>Fee Type<select style={inputStyle} value={feeType} onChange={e=>changeFeeType(e.target.value)}>{['Admission Fee','Renewal Fee','Monthly School Fee',...(studentHasVan(selectedStudent)?['Monthly Van Fee']:[]),'Exam Fee','Other Fee'].map(x=><option key={x}>{x}</option>)}</select></label>
     <label style={labelStyle}>Amount (₹)<input style={inputStyle} type="number" min="1" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
     <label style={labelStyle}>Payment Date<input style={inputStyle} type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)}/></label>
     <label style={labelStyle}>Academic Session<input style={inputStyle} value={year} onChange={e=>changeYear(e.target.value)}/></label>
     <label style={labelStyle}>Payment Mode<select style={inputStyle} value={method} onChange={e=>setMethod(e.target.value)}>{['Cash','UPI','Bank','Online'].map(x=><option key={x}>{x}</option>)}</select></label>
     {monthlyFeeType&&<div style={{gridColumn:'1/-1'}}><div style={labelStyle}>{feeType==='Monthly School Fee'?'School Fee Months':`Van Fee Months (starts ${vanStartMonth})`} (Paid months cannot be selected)</div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(105px,1fr))',gap:8}}>{eligibleMonths.map(m=>{const locked=paidMonths.includes(m);const checked=months.includes(m);return <label key={m} style={{display:'flex',alignItems:'center',gap:6,padding:9,border:'1px solid #cbd5e1',borderRadius:8,background:locked?'#ecfdf5':checked?'#eff6ff':'#fff',opacity:locked ? 0.7 : 1}}><input type="checkbox" disabled={locked} checked={locked||checked} onChange={()=>toggleMonth(m)}/><span>{m}{locked?' ✓ Paid':''}</span></label>})}</div></div>}
     {feeType==='Monthly School Fee'&&studentHasVan(selectedStudent)&&<div style={{gridColumn:'1/-1',border:'1px solid #cbd5e1',borderRadius:9,padding:10}}><label style={{display:'flex',gap:8,alignItems:'center',fontWeight:700}}><input type="checkbox" checked={includeVanTogether} onChange={e=>{setIncludeVanTogether(e.target.checked);setVanMonths([]);}}/> Collect Van Fee together in the same receipt</label>{includeVanTogether&&<div style={{marginTop:10}}><div style={labelStyle}>Van Fee Months (starts {vanStartMonth}; already-paid months cannot be selected)</div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(105px,1fr))',gap:7}}>{eligibleVanMonths.map(m=>{const locked=vanPaidMonths.includes(m);const checked=vanMonths.includes(m);return <label key={m} style={{display:'flex',alignItems:'center',gap:6,padding:8,border:'1px solid #cbd5e1',borderRadius:8,background:locked?'#ecfdf5':checked?'#eff6ff':'#fff',opacity:locked ? 0.7 : 1}}><input type="checkbox" disabled={locked} checked={locked||checked} onChange={()=>setVanMonths(old=>old.includes(m)?old.filter(x=>x!==m):[...old,m])}/><span>{m}{locked?' ✓ Paid':''}</span></label>})}</div><div style={{fontSize:12,color:'#64748b',marginTop:7}}>Van Fee: {money(feeAmountFor(selectedStudent,'Monthly Van Fee'))} per month · Selected: {vanMonths.length} month(s) · {money(vanMonths.length*feeAmountFor(selectedStudent,'Monthly Van Fee'))}</div></div>}</div>}
     <label style={labelStyle}>Notes<input style={inputStyle} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
     <button type="submit" style={{...primary,opacity:paymentSaving?0.65:1}} disabled={paymentSaving}>{paymentSaving?'Saving Payment...':'Save Payment & Create Receipt'}</button>
    </form>
    {viewReceipt&&receiptCard(viewReceipt)}
    {selectedStudent&&feeSummary&&<div style={{border:'1px solid #cbd5e1',borderRadius:12,padding:14,margin:'14px 0',background:'#f8fafc'}}>
     <h3 style={{margin:'0 0 8px'}}>Student Fee Status</h3>
     <div style={{fontSize:13,color:'#475569',lineHeight:1.7}}><b>{selectedStudent.name}</b> · Class {selectedStudent.className} · Admission No: {selectedStudent.admissionNo||'—'}<br/>Father: {selectedStudent.fatherName||'—'} · Mobile: {selectedStudent.whatsapp||selectedStudent.phone||'—'}</div>
     <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:9,marginTop:12}}>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>Previous Session Due</small><div style={{fontSize:18,fontWeight:800,color:'#b45309'}}>{money(feeSummary.previousDue)}</div></div>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>{year} Due</small><div style={{fontSize:18,fontWeight:800,color:'#b45309'}}>{money(feeSummary.currentDue)}</div></div>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>Total Monthly Fee Balance</small><div style={{fontSize:18,fontWeight:800,color:feeSummary.totalDue>0?'#b91c1c':'#15803d'}}>{money(feeSummary.totalDue)}</div></div>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:10}}><small>Total Fees Received</small><div style={{fontSize:18,fontWeight:800,color:'#166534'}}>{money(feeSummary.totalPaid)}</div></div>
     </div>
     <h4 style={{margin:'14px 0 6px'}}>Previous Fee Payments</h4>
     {renderTable(['Date','Session','Fee Type','Months','Received','Receipt No.'],feeSummary.history.map(p=>[p.paymentDate,p.academicYear,p.feeType,p.months||'—',money(p.amount),p.receiptNo||'—']))}
     <p style={{fontSize:12,color:'#64748b',marginBottom:0}}>Note: Balance above is calculated from available class-wise monthly school/van fee structures and paid-month records. Admission, renewal, exam fees, discounts and unrecorded previous balances are not included in this monthly balance.</p>
    </div>}
    <p style={{fontSize:13,color:'#64748b'}}>Payment save hone par Receipt, Ledger, Dues aur Reports isi record se update honge.</p>
   </>;
  }

  if(active==='Fee Structure')return <><h3>Current Session Fee Structure</h3><form onSubmit={saveStructure} style={formGrid}><label style={labelStyle}>Class<select style={inputStyle} required value={className} onChange={e=>setClassName(e.target.value)}><option value="">Select Class</option>{CLASS_OPTIONS.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label>{[['Monthly School Fee',monthlyFee,setMonthlyFee],['Admission Fee',admissionFee,setAdmissionFee],['Monthly Van Fee',vanFee,setVanFee],['Renewal Fee',renewalFee,setRenewalFee],['Exam Fee (annual)',examFee,setExamFee],['Other Annual Fee',otherFee,setOtherFee]].map(([l,v,f])=><label key={l} style={labelStyle}>{l}<input style={inputStyle} type="number" min="0" value={v} onChange={e=>f(e.target.value)}/></label>)}<button style={primary}>Save Fee Structure</button></form>{renderTable(['Class','School / Month','Admission','Van / Month','Renewal','Exam','Other','Session'],structures.map(x=>[x.className,money(x.monthlyFee),money(x.admissionFee),money(x.vanFee),money(x.renewalFee),money(x.examFee),money(x.otherFee),x.academicYear]))}
 <div style={{border:'1px solid #cbd5e1',borderRadius:12,padding:14,marginTop:18}}><h3 style={{marginTop:0}}>Annual Class-wise & Route-wise Fee Update</h3><p style={{fontSize:13,color:'#64748b'}}>Updates apply only to the selected session. Confirm before updating all matching students.</p><label style={labelStyle}>Academic Session<select style={inputStyle} value={year} onChange={e=>setYear(e.target.value)}>{[...new Set([year,...structures.map(x=>x.academicYear).filter(Boolean)])].sort().reverse().map(y=><option key={y}>{y}</option>)}</select></label><form onSubmit={bulkUpdateClassFee} style={formGrid}><label style={labelStyle}>Select Class<select style={inputStyle} value={feeUpdateClass} onChange={e=>setFeeUpdateClass(e.target.value)}><option value="">Select Class</option>{collectionClasses.map(x=><option key={x} value={x}>{getClassLabel(x)}</option>)}</select></label><label style={labelStyle}>New Monthly School Fee<input style={inputStyle} type="number" min="0" value={bulkSchoolFee} onChange={e=>setBulkSchoolFee(e.target.value)} placeholder="Enter amount"/></label><button style={primary} disabled={sessionBusy}>Update All Students of Class</button></form><form onSubmit={bulkUpdateRouteFee} style={formGrid}><label style={labelStyle}>Select Van Route<select style={inputStyle} value={feeUpdateRoute} onChange={e=>setFeeUpdateRoute(e.target.value)}><option value="">Select Route</option>{routeNames.map(x=><option key={x}>{x}</option>)}</select></label><label style={labelStyle}>New Monthly Van Fee<input style={inputStyle} type="number" min="0" value={bulkVanFee} onChange={e=>setBulkVanFee(e.target.value)} placeholder="Enter amount"/></label><button style={primary} disabled={sessionBusy}>Update All Students of Route</button></form></div>
 <div style={{border:'1px solid #cbd5e1',borderRadius:12,padding:14,marginTop:18}}><h3 style={{marginTop:0}}>Academic Session & Student Promotion</h3><p style={{fontSize:13,color:'#64748b'}}>Create next session once. Students move to the next class; Class 10 moves to Passed Out. Old session data is saved in studentSessionHistory.</p><label style={labelStyle}>New Academic Session<input style={inputStyle} value={newSession} onChange={e=>setNewSession(e.target.value)} placeholder={suggestedNextSession}/></label><button style={primary} disabled={sessionBusy} onClick={()=>setPromotionPreview(true)}>Preview Student Promotion</button>{promotionPreview&&<div style={{marginTop:12}}><b>Promotion Preview · {newSession}</b>{renderTable(['Current Class','Next Class','Students'],classOrder.map(c=>[c,nextClassOf(c),activeForPromotion.filter(st=>String(st.className).trim()===c).length]).filter(r=>r[2]>0))}<p style={{fontSize:13,color:'#b45309'}}>Class 10 students will be marked Passed Out. Review counts before confirming.</p><button style={{...primary,background:'#15803d'}} disabled={sessionBusy} onClick={createNextSession}>Confirm & Create New Session</button><button style={secondary} onClick={()=>setPromotionPreview(false)}>Cancel</button></div>}</div>
 <div style={{border:'1px solid #cbd5e1',borderRadius:12,padding:14,marginTop:18}}><h3 style={{marginTop:0}}>Passed Out Students</h3><p style={{fontSize:13,color:'#64748b'}}>Class 10 students moved out during session promotion are stored separately here. Their historical student and fee records remain preserved.</p>{renderTable(['Student','Admission No.','Last Class','Passed Out Session'],students.filter(st=>st.passedOut||st.status==='Passed Out').map(st=>[st.name,st.admissionNo,st.sessionPromotion?.fromClass||'10',st.sessionPromotion?.to||'Passed Out']))}</div></>;
  const remarksForStudent=st=>parentRemarks.filter(r=>r.studentId===st?.id&&r.schoolId===schoolId).sort((a,b)=>String(b.createdAtText||'').localeCompare(String(a.createdAtText||'')));
  const parentPhone=st=>String(st?.phone||st?.whatsapp||'').replace(/[^\d+]/g,'');
  const openParentCall=st=>{const phone=parentPhone(st);if(!phone){setMessage('Is student ke record me parent mobile number nahi hai.');return;}window.location.href=`tel:${phone}`;};
  const openParentSms=(st,pendingAmount=0)=>{const phone=parentPhone(st);if(!phone){setMessage('Is student ke record me parent mobile number nahi hai.');return;}const template=smsTemplate||defaultSmsTemplate;const body=template.replace(/\{student_name\}/g,st?.name||'Student').replace(/\{class\}/g,getClassLabel(st?.className||'')).replace(/\{pending_fee\}/g,money(pendingAmount)).replace(/\{school_name\}/g,schoolName||'Iqra Public School');window.location.href=`sms:${phone}?body=${encodeURIComponent(body)}`;};
  const saveParentRemark=async()=>{if(!remarkStudent||!remarkText.trim())return;setRemarkSaving(true);try{await addDoc(collection(db,'parentCallRemarks'),{schoolId,studentId:remarkStudent.id,studentName:remarkStudent.name||'',className:remarkStudent.className||'',parentName:remarkStudent.fatherName||'',phone:remarkStudent.phone||remarkStudent.whatsapp||'',remark:remarkText.trim(),followUpDate:remarkFollowUp||'',status:remarkStatus,createdAt:serverTimestamp(),createdAtText:new Date().toISOString(),createdBy:userId||profile?.uid||''});setRemarkText('');setRemarkFollowUp('');setRemarkStatus('Pending');setRemarkStudent(null);setMessage('Parent call remark saved. It will appear in Fee Dues and Fee Defaulter.');}catch(e){setError(e.message||'Remark could not be saved.');}finally{setRemarkSaving(false);}};
  const parentCallPanel=(st,pendingAmount=0)=>{if(!canViewParentCommunication)return null;const rows=remarksForStudent(st);return <div style={{display:'grid',gap:8,minWidth:180}}><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>{canCallParent&&<button type="button" style={{...primary,background:'#15803d',padding:'7px 10px'}} onClick={()=>openParentCall(st)}>☎ Call</button>}{canCallParent&&<button type="button" style={{...secondary,padding:'7px 10px'}} onClick={()=>openParentSms(st,pendingAmount)}>✉ SMS</button>}{canAddParentRemark&&<button type="button" style={{...secondary,padding:'7px 10px'}} onClick={()=>{setRemarkStudent(st);setRemarkText('');setRemarkFollowUp('');setRemarkStatus('Pending');}}>+ Remarks</button>}</div>{rows.length>0?<div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:8,padding:8,fontSize:12}}><b>Last Remark · {rows[0].followUpDate?`Follow-up ${rows[0].followUpDate}`:'No follow-up date'}</b><div style={{marginTop:4,whiteSpace:'pre-wrap'}}>{rows[0].remark}</div><div style={{color:'#64748b',marginTop:3}}>{rows[0].status||'Pending'} · {rows.length} call record(s)</div><button type="button" style={{...secondary,padding:'5px 8px',marginTop:5}} onClick={()=>{setRemarkStudent(st);setRemarkText('');setRemarkFollowUp('');setRemarkStatus('Pending');}}>View History</button></div>:<small style={{color:'#64748b'}}>No call remarks yet</small>}</div>;};
  const parentRemarkDialog=remarkStudent?<div style={{position:'fixed',inset:0,zIndex:10000,background:'rgba(15,23,42,.55)',display:'grid',placeItems:'center',padding:14}}><div className="finance-card" style={{background:'#fff',width:'min(560px,100%)',maxHeight:'90vh',overflow:'auto',padding:16,boxShadow:'0 20px 60px #0004'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><h3 style={{margin:0}}>Parent Call & Remarks</h3><button type="button" style={secondary} onClick={()=>setRemarkStudent(null)}>Close</button></div><p className="muted">{remarkStudent.name} · {remarkStudent.className} · {remarkStudent.fatherName||'Parent'} · {remarkStudent.phone||remarkStudent.whatsapp||'No mobile'}</p><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{canCallParent&&<button type="button" style={{...primary,background:'#15803d'}} onClick={()=>openParentCall(remarkStudent)}>☎ Call Parent</button>}</div><h4>Previous Call History</h4>{remarksForStudent(remarkStudent).length?remarksForStudent(remarkStudent).map(r=><div key={r.id} style={{border:'1px solid #e2e8f0',borderRadius:8,padding:10,marginBottom:7}}><div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><b>{r.createdAtText?new Date(r.createdAtText).toLocaleString('en-IN'):'Saved call'}</b>{canDeleteParentRemark&&<button type="button" style={{...secondary,color:'#b91c1c',padding:'5px 8px'}} onClick={async()=>{if(window.confirm('Delete this remark from all fee screens?')){try{await deleteDoc(doc(db,'parentCallRemarks',r.id));setMessage('Remark deleted from all fee screens.');}catch(e){setError(e.message||'Delete failed.');}}}}>Delete</button>}</div><div style={{whiteSpace:'pre-wrap',marginTop:5}}>{r.remark}</div><small className="muted">Status: {r.status||'Pending'} {r.followUpDate?`· Follow-up: ${r.followUpDate}`:''}</small></div>):<p className="muted">No previous call remarks.</p>}{canAddParentRemark&&<><h4>Add New Remark</h4><label style={labelStyle}>What did the parent say?<textarea style={{...inputStyle,minHeight:85}} value={remarkText} onChange={e=>setRemarkText(e.target.value)} placeholder="Write parent response / payment promise / reason..."/></label><div style={formGrid}><label style={labelStyle}>Next Follow-up Date<input type="date" style={inputStyle} value={remarkFollowUp} onChange={e=>setRemarkFollowUp(e.target.value)}/></label><label style={labelStyle}>Status<select style={inputStyle} value={remarkStatus} onChange={e=>setRemarkStatus(e.target.value)}><option>Pending</option><option>Promised</option><option>No Response</option><option>Paid</option><option>Follow-up Required</option></select></label></div><div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:12}}><button type="button" style={secondary} onClick={()=>setRemarkStudent(null)}>Cancel</button><button type="button" style={primary} disabled={remarkSaving||!remarkText.trim()} onClick={saveParentRemark}>{remarkSaving?'Saving...':'Save Remark'}</button></div></>}</div></div>:null;
  if(active==='Fee Dues'){
   const normalize=value=>String(value??'').toLowerCase().replace(/\s+/g,' ').trim();
   const digits=value=>String(value??'').replace(/\D/g,'');
   const queryText=normalize(search);
   const queryDigits=digits(search);
   const yearStudents=students.filter(st=>!st.passedOut&&st.status!=='Passed Out'&&(duesClass==='All Classes'||String(st.className||'').trim()===String(duesClass).trim()));
   const searched=yearStudents.filter(st=>{
    const textFields=[st.name,st.admissionNo,st.penNumber,st.fatherName,st.phone,st.whatsapp,st.rollNo,st.rollNumber,st.aadhaarLast4,st.aadhaar];
    const textMatch=textFields.some(value=>normalize(value).includes(queryText));
    const aadhaarDigits=digits(st.aadhaarLast4||st.aadhaar||'');
    const phoneDigits=digits(st.phone||st.whatsapp||'');
    const numericMatch=!!queryDigits&&(aadhaarDigits.includes(queryDigits)||phoneDigits.includes(queryDigits)||digits(st.admissionNo).includes(queryDigits)||digits(st.rollNo||st.rollNumber).includes(queryDigits));
    return !queryText||textMatch||numericMatch;
   });
   const allStudentRows=searched.map(st=>({student:st,detail:feeDueDetails(st,year)}));
   // The selected month means ONLY that month's monthly dues. Annual/one-time
   // charges are shown under All Months and in the student's full-year details.
   const forSelectedMonth=detail=>{
    if(duesMonth==='All Months')return detail;
    const lines=detail.lines.filter(line=>line.month===duesMonth);
    const totals={};
    lines.forEach(line=>{totals[line.type]=(totals[line.type]||0)+Number(line.amount||0);});
    const gross=lines.reduce((sum,line)=>sum+Number(line.amount||0),0);
    return {...detail,lines,totals,gross,discountTotal:0,discountApplied:0,discountRecords:[],grand:gross};
   };
   const monthFiltered=allStudentRows.map(x=>({...x,detail:forSelectedMonth(x.detail)}));
   const chosen=students.find(st=>st.id===duesStudentId);
   const chosenDetail=chosen?feeDueDetails(chosen,year):null;
   // Build a complete month-by-month status view for the selected student.
   // A month after the current session month remains blank unless a payment
   // has already been recorded for it.
   const chosenMonthlyStatus=chosen&&!chosenDetail?.missingStructure?(()=>{
    const saved=chosen.feeConfig||{};
    const matchesSaved=String(saved.academicYear||chosen.academicYear||'')===String(year);
    const structure=structures.find(x=>x.className===chosen.className&&x.academicYear===year);
    const feeSource=matchesSaved?{monthlyFee:saved.monthlySchoolFee,vanFee:(saved.transportOpted===true||saved.transportOpted==='Yes'||chosen.transportOpted===true||chosen.transportOpted==='Yes')?(saved.monthlyVanFee??structure?.vanFee):0}:structure;
    if(!feeSource)return [];
    const dueMonths=new Set(monthsDueThrough(year,chosen));
    const schoolPaid=new Set(paidMonthsFor(chosen.id,'Monthly School Fee',year));
    const vanPaid=new Set(paidMonthsFor(chosen.id,'Monthly Van Fee',year));
    const dateForMonth=(type,month)=>{const payment=paymentForMonth(chosen.id,type,year,month);return payment?paymentDateValue(payment)||'—':'—';};
    const vanStart=vanStartMonthFor(chosen);
    const rows=[];
    monthNames.forEach(month=>{
     const add=(feeName,rate,paidSet)=>{
      const amount=Number(rate||0);
      if(amount<=0)return;
      let status='';
      if(paidSet.has(month))status='Paid';
      else if(dueMonths.has(month))status='Unpaid';
      else status='Upcoming';
      rows.push({month,feeName:feeName==='School Fee'?'Monthly School Fee':'Monthly Van Fee',status,amount:status==='Unpaid'?amount:0,paymentDate:status==='Paid'?dateForMonth(feeName==='Monthly Van Fee'?'Monthly Van Fee':'Monthly School Fee',month):'—'});
     };
     add('School Fee',feeSource.monthlyFee,schoolPaid);
     if(monthIndex(month)>=monthIndex(vanStart))add('Van Fee',feeSource.vanFee,vanPaid);
    });
    return rows;
   })():[];
   const summaryClasses=duesClass==='All Classes'?collectionClasses:[duesClass];
   const classSummary=summaryClasses.map(c=>{
    const list=activeStudents.filter(st=>String(st.className||'').trim()===String(c).trim()).map(st=>({st,d:forSelectedMonth(feeDueDetails(st,year))}));
    const due=list.filter(x=>x.d.grand>0);
    return {className:c,totalStudents:list.length,count:due.length,total:due.reduce((a,x)=>a+x.d.grand,0)};
   }).filter(x=>x.totalStudents>0);
   // Monthly aggregates are calculated from each student's actual outstanding lines.
   // Paid months are absent from feeDueDetails; future months are not generated.
   const monthlySummaryStudents=activeStudents.filter(st=>duesClass==='All Classes'||String(st.className||'').trim()===String(duesClass).trim());
   const monthlySummary=monthNames.map(month=>{
    const byType={'Monthly School Fee':0,'Van Fee':0};
    let total=0,studentCount=0;
    monthlySummaryStudents.forEach(st=>{
     const d=feeDueDetails(st,year);
     const lines=d.lines.filter(line=>line.month===month);
     const due=lines.reduce((a,line)=>a+Number(line.amount||0),0);
     if(due>0){total+=due;studentCount++;}
     lines.forEach(line=>{byType[line.type]=(byType[line.type]||0)+Number(line.amount||0);});
    });
    return {month,total,studentCount,school:byType['Monthly School Fee']||0,van:byType['Van Fee']||0};
   }).filter(x=>x.total>0);
   const wholeSchoolMonthTotal=monthlySummary.reduce((a,x)=>a+x.total,0);
   return <div style={{display:'grid',gap:14}}>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:10}}>
     <label style={labelStyle}>Academic Year<select style={inputStyle} value={year} onChange={e=>{setYear(e.target.value);setDuesStudentId('');}}>{['2026-27','2025-26','2024-25','2023-24'].map(x=><option key={x}>{x}</option>)}</select></label>
     <label style={labelStyle}>Class<select style={inputStyle} value={duesClass} onChange={e=>{setDuesClass(e.target.value);setDuesStudentId('');}}><option>All Classes</option>{collectionClasses.map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></label>
     <label style={labelStyle}>Summary View<select style={inputStyle} value={duesSummaryMode} onChange={e=>setDuesSummaryMode(e.target.value)}><option>Class-wise</option><option>Monthly (All Students)</option></select></label>
     <label style={labelStyle}>Month Filter<select style={inputStyle} value={duesMonth} onChange={e=>setDuesMonth(e.target.value)}><option>All Months</option>{monthNames.map(m=><option key={m}>{m}</option>)}</select></label>
    </div>
    <input style={inputStyle} placeholder="Search Name / Mobile / Aadhaar Last 4 Digits / Admission No. / Roll No. / PEN / Father Name" value={search} onChange={e=>setSearch(e.target.value)}/>
    {duesSummaryMode==='Monthly (All Students)'?
     <div className="finance-card"><h3 style={{marginTop:0}}>Whole School Monthly Pending Summary · {year}</h3><p className="muted">पूरे स्कूल (या चुनी हुई Class) के हर महीने के वास्तविक बकाया School Fee और Van Fee का जोड़। Paid और भविष्य के महीने शामिल नहीं हैं।</p>{renderTable(['Month','School Fee Pending','Van Fee Pending','Students with Due','Total Pending'],monthlySummary.filter(x=>duesMonth==='All Months'||x.month===duesMonth).map(x=>[x.month,money(x.school),money(x.van),x.studentCount,money(x.total)]))}<div style={{display:'flex',justifyContent:'flex-end',padding:12,background:'#eff6ff',borderRadius:8,fontWeight:800}}>Selected Period Total: {money(monthlySummary.filter(x=>duesMonth==='All Months'||x.month===duesMonth).reduce((a,x)=>a+x.total,0))}</div></div>
     :
     <div className="finance-card"><h3 style={{marginTop:0}}>{duesClass==='All Classes'?'Class-wise Fee Summary':'Month-wise Pending Summary · '+duesClass} · {year}</h3>{duesClass==='All Classes'?renderTable(['Class','Total Students','Students with Due','Total Pending'],classSummary.map(x=>[<button style={secondary} onClick={()=>{setDuesClass(x.className);setDuesStudentId('');setDuesMonth('All Months');}}>{x.className}</button>,x.totalStudents,x.count,money(x.total)])):renderTable(['Month','School Fee Pending','Van Fee Pending','Total Pending'],monthlySummary.filter(x=>duesMonth==='All Months'||x.month===duesMonth).map(x=>[x.month,money(x.school),money(x.van),money(x.total)]))}</div>}
    <div className="finance-card"><h3 style={{marginTop:0}}>Student-wise Fee Status · {duesMonth}</h3><p className="muted">नाम या अन्य विवरण से विद्यार्थी खोजें। View Details में केवल उस विद्यार्थी की पूरी साल की Pending Fees और month-wise status दिखेगा।</p>{renderTable(['Student','Class','Father','Mobile','Fee Status','Pending','Call & Remarks','Details'],monthFiltered.map(x=>[x.student.name||'—',x.student.className||'—',x.student.fatherName||'—',x.student.phone||x.student.whatsapp||'—',x.detail.missingStructure?<span style={{color:'#b45309',fontWeight:700}}>Fee Setup Missing</span>:x.detail.grand>0?<span style={{color:'#b91c1c',fontWeight:700}}>Pending</span>:<span style={{color:'#15803d',fontWeight:700}}>Fully Paid</span>,money(x.detail.grand),parentCallPanel(x.student),<button style={primary} onClick={()=>setDuesStudentId(x.student.id)}>View Details</button>]))}</div>
    {chosen&&chosenDetail&&<div className="finance-card"><div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 5px'}}>{chosen.name}</h3><div className="muted">{chosen.className} · Father: {chosen.fatherName||'—'} · Mobile: {chosen.phone||chosen.whatsapp||'—'}</div></div><button style={secondary} onClick={()=>setDuesStudentId('')}>Close</button></div><label style={{...labelStyle,marginTop:14}}>Academic Year<select style={inputStyle} value={year} onChange={e=>setYear(e.target.value)}>{['2026-27','2025-26','2024-25','2023-24'].map(x=><option key={x}>{x}</option>)}</select></label>{chosenDetail.missingStructure?<p style={{color:'#b45309',fontWeight:700}}>Fee Setup Missing for {year}. Please check this student's Admission Form Fee Setup or add a Fee Structure for this class and academic year.</p>:<><h4>Month-wise Fee Status · {year}</h4><p className="muted">हर महीने के नीचे जमा फीस हरे रंग में, बाकी फीस लाल रंग में और आने वाले महीनों में खाली दिखेगी।</p>{renderTable(['Month','Fee Name','Status','Payment Date','Amount'],chosenMonthlyStatus.map(row=>[row.month,row.feeName,row.status==='Paid'?<span style={{color:'#15803d',fontWeight:700}}>Paid ✓</span>:row.status==='Unpaid'?<span style={{color:'#b91c1c',fontWeight:700}}>✕ Unpaid</span>:<span style={{color:'#1d4ed8',fontWeight:700}}>◷ Upcoming</span>,row.paymentDate||'—',row.status==='Unpaid'?money(row.amount):row.status==='Paid'?'Paid':'—']))}<h4>Annual / One-time Fee Status</h4>{renderTable(['Fee Name','Status','Payment Date','Pending Amount'],(chosenDetail.oneTimeDetails||[]).map(x=>[x.type,x.status,x.paymentDates.length?x.paymentDates.join(', '):'—',money(x.due)]))}{chosenDetail.discountRecords?.length>0&&<><h4>Applied Discount / Scholarship</h4>{renderTable(['Student','Amount','Reason','Session'],chosenDetail.discountRecords.map(x=>[x.studentName||chosen.name,money(x.amount),x.reason||'—',x.academicYear||year]))}</>}{chosenDetail.grand===0&&<p style={{color:'#15803d',fontWeight:700}}>No pending fee. This student is Fully Paid for the selected session.</p>}<h4>Category-wise Total Pending</h4>{renderTable(['Fee Category','Total Pending'],Object.entries(chosenDetail.totals).map(([k,v])=>[k,money(v)]))}<div style={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:12,padding:12,background:'#fff1f2',borderRadius:8}}><div style={{display:'grid',gap:6,width:'100%'}}><div style={{display:'flex',justifyContent:'space-between'}}><b>Gross Pending</b><b>{money(chosenDetail.gross??chosenDetail.grand)}</b></div>{chosenDetail.discountApplied>0&&<div style={{display:'flex',justifyContent:'space-between',color:'#15803d'}}><b>Discount / Scholarship</b><b>-{money(chosenDetail.discountApplied)}</b></div>}<div style={{display:'flex',justifyContent:'space-between',fontSize:18}}><b>Net Grand Total Due</b><strong style={{color:chosenDetail.grand>0?'#be123c':'#15803d'}}>{money(chosenDetail.grand)}</strong></div></div></div><div style={{display:'flex',gap:7,flexWrap:'wrap',marginTop:12}}><button style={secondary} onClick={()=>duesShare(chosen,chosenDetail,chosenMonthlyStatus,year)}>Share with Parents</button><button style={secondary} onClick={()=>duesCopy(chosen,chosenDetail,chosenMonthlyStatus,year)}>Copy</button><button style={secondary} onClick={()=>duesPrint(chosen,chosenDetail,chosenMonthlyStatus,year)}>PDF / Print</button></div></>}</div>}
    <p className="muted">Automatic dues use the selected session's saved student Fee Setup first, then the class Fee Structure as fallback. Monthly School/Van fees are calculated from April through the current month. One-time fees are included only when configured. Aadhaar search uses the stored Aadhaar field or last four digits; keep full Aadhaar masked and protected.</p>
    {parentRemarkDialog}
   </div>;
  }
  if(active==='Fee Defaulter Management'){
   const pct=Math.max(0,Math.min(100,Number(defaulterPercent)||0));
   const groups=collectionClasses.map(cls=>{
    const rows=activeStudents.filter(st=>String(st.className||'').trim()===String(cls).trim()).map(st=>{
     const detail=feeDueDetails(st,year);
     const paidRows=activePayments.filter(p=>p.studentId===st.id&&paymentBelongsToSession(p,year));
     const paidTotal=paidRows.reduce((a,p)=>a+Number(p.amount||0),0);
     const applicable=Number(detail.gross||0)+paidTotal;
     const pending=Number(detail.grand||0);
     const percent=applicable>0?pending/applicable*100:0;
     return {st,detail,paidRows,paidTotal,applicable,pending,percent};
    }).filter(x=>!x.detail.missingStructure&&x.applicable>0&&x.percent>pct);
    return {cls,rows};
   }).filter(g=>g.rows.length);
   const allRows=groups.flatMap(g=>g.rows);
   const selected=allRows.find(x=>x.st.id===defaulterStudentId)||null;
   const autoFollowUpIds=followUpSettings.enabled?allRows.filter(x=>x.pending>=Number(followUpSettings.minimumPending||0)).map(x=>x.st.id):[];
   const followUpIds=[...new Set([...autoFollowUpIds,...(followUpSettings.manualStudentIds||[])])];
   const followUpRows=allRows.filter(x=>followUpIds.includes(x.st.id));
   const todayFollowUps=followUpRows.filter(x=>{const latest=remarksForStudent(x.st)[0];return latest&&latest.followUpDate&&latest.followUpDate<=todayLocal()&&(latest.status||'Pending')!=='Paid';});
   const categoryNames=['Monthly School Fee','Monthly Van Fee','Admission Fee','Renewal Fee','Exam Fee','Other Fee'];
   const categorySummary=st=>{
    const due=feeDueDetails(st,year);const paidRows=activePayments.filter(p=>p.studentId===st.id&&paymentBelongsToSession(p,year));
    return categoryNames.map(name=>{const dueAmount=due.lines.filter(l=>l.type===name||(name==='Monthly Van Fee'&&l.type==='Van Fee')).reduce((a,l)=>a+Number(l.amount||0),0);const paidAmount=paidRows.filter(p=>p.feeType===name||(name==='Monthly Van Fee'&&p.feeType==='Monthly Van Fee')).reduce((a,p)=>a+Number(p.amount||0),0);return {name,total:dueAmount+paidAmount,paid:paidAmount,pending:dueAmount};}).filter(x=>x.total>0||x.paid>0);
   };
   const monthRows=st=>{
    const saved=st.feeConfig||{};
    const matchesSaved=String(saved.academicYear||st.academicYear||'')===String(year);
    const structure=structures.find(x=>x.className===st.className&&x.academicYear===year);
    const source=st.importSource==='csv-student-import'?structure:(matchesSaved?{monthlyFee:saved.monthlySchoolFee,vanFee:(saved.transportOpted===true||saved.transportOpted==='Yes'||st.transportOpted===true||st.transportOpted==='Yes')?(saved.monthlyVanFee??structure?.vanFee):0}:structure);
    if(!source)return [];
    const dueMonths=new Set(monthsDueThrough(year,st));
    const vanStart=vanStartMonthFor(st);
    const out=[];
    const feeTypes=[{type:'Monthly School Fee',rate:Number(source.monthlyFee||0),eligible:()=>true},{type:'Monthly Van Fee',rate:Number(source.vanFee||0),eligible:month=>monthIndex(month)>=monthIndex(vanStart)}];
    monthNames.forEach(month=>{
     feeTypes.forEach(fee=>{
      if(fee.rate<=0||!fee.eligible(month))return;
      const matching=activePayments.filter(p=>p.studentId===st.id&&paymentBelongsToSession(p,year)&&String(p.status||'paid').toLowerCase()!=='cancelled'&&String(p.feeType||'').trim().toLowerCase()===fee.type.toLowerCase()&&String(p.months||'').split(',').map(x=>x.trim().toLowerCase()).includes(month.toLowerCase()));
      const payment=matching.sort((a,b)=>String(paymentDateValue(b)||'').localeCompare(String(paymentDateValue(a)||'')))[0]||null;
      const status=payment?'Paid':dueMonths.has(month)?'Unpaid':'Upcoming';
      out.push({month,feeName:payment?.feeType||fee.type,status,paymentDate:payment?paymentDateValue(payment)||'—':'—',amount:status==='Unpaid'?fee.rate:0,payments:matching});
     });
    });
    return out;
   };
   const reportHtml=`<h2>Fee Defaulter Report · ${year} · More than ${pct}% pending</h2>${groups.map(g=>`<h3>${escapeHtml(g.cls)}</h3>${table(['Student','Admission No.','Pending','Pending %'],g.rows.map(x=>[x.st.name,x.st.admissionNo||'—',money(x.pending),x.percent.toFixed(1)+'%']))}`).join('')}`;
   return <div style={{display:'grid',gap:14}}>
    <div className="finance-card" style={{padding:14}}><h3 style={{marginTop:0}}>Fee Defaulter Management · {year}</h3><p className="muted">Only students whose outstanding fee is greater than the selected percentage of their applicable session fee are listed. Future monthly dues are excluded.</p>
     <div className="finance-card" style={{padding:12,margin:'12px 0',border:'1px solid #bfdbfe',background:'#f8fbff'}}>
      <h4 style={{margin:'0 0 8px'}}>Parent Follow-up Settings · School Admin</h4>
      <p className="muted" style={{margin:'0 0 10px'}}>यह सेटिंग केवल Follow-up चयन को नियंत्रित करती है। ऊपर की मौजूदा Defaulter प्रतिशत सूची और उसकी गणना नहीं बदलेगी।</p>
      <div style={formGrid}>
       <label style={labelStyle}>Minimum Pending Fee (₹)<input style={inputStyle} type="number" min="0" value={followUpSettings.minimumPending} disabled={isTeacher||profile?.role!=='schooladmin'} onChange={e=>setFollowUpSettings(v=>({...v,minimumPending:e.target.value}))}/></label>
       <label style={{...labelStyle,display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={followUpSettings.enabled} disabled={isTeacher||profile?.role!=='schooladmin'} onChange={e=>setFollowUpSettings(v=>({...v,enabled:e.target.checked}))}/> Enable automatic amount-based selection</label>
      </div>
      {!isTeacher&&profile?.role==='schooladmin'&&<button type="button" style={primary} disabled={followUpSettingsSaving} onClick={()=>saveFollowUpSettings({...followUpSettings,minimumPending:Math.max(0,Number(followUpSettings.minimumPending)||0)})}>{followUpSettingsSaving?'Saving…':'Save Follow-up Settings'}</button>}
      <div style={{marginTop:10,fontSize:13,color:'#334155'}}>Automatic selected: <b>{autoFollowUpIds.length}</b> · Manual selected: <b>{(followUpSettings.manualStudentIds||[]).filter(id=>allRows.some(x=>x.st.id===id)).length}</b> · Total Follow-up: <b>{followUpRows.length}</b></div>
     </div>
     {!isTeacher&&profile?.role==='schooladmin'&&<div className="finance-card" style={{padding:12,border:'1px solid #c7d2fe',background:'#f8faff'}}>
      <h4 style={{margin:'0 0 6px'}}>Parent SMS Template · School Admin</h4>
      <p className="muted" style={{margin:'0 0 8px'}}>यह मैसेज एक बार Save करें। हर विद्यार्थी के SMS में नाम, कक्षा, बकाया फीस और स्कूल का नाम अपने आप भर जाएगा।</p>
      <textarea style={{...inputStyle,minHeight:125,resize:'vertical'}} value={smsTemplate} onChange={e=>setSmsTemplate(e.target.value)} />
      <div className="muted" style={{fontSize:12,margin:'7px 0'}}>Available fields: {'{student_name}'}, {'{class}'}, {'{pending_fee}'}, {'{school_name}'}</div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
       <button type="button" style={primary} disabled={smsTemplateSaving} onClick={saveSmsTemplate}>{smsTemplateSaving?'Saving…':'Save / Update SMS Template'}</button>
       <button type="button" style={secondary} onClick={()=>setSmsTemplate(defaultSmsTemplate)}>Reset Default</button>
      </div>
     </div>}
     <div style={formGrid}><label style={labelStyle}>Academic Session<select style={inputStyle} value={year} onChange={e=>{setYear(e.target.value);setDefaulterStudentId('');}}>{[...new Set([year,...structures.map(x=>x.academicYear).filter(Boolean)])].sort().reverse().map(y=><option key={y}>{y}</option>)}</select></label><label style={labelStyle}>Pending Percentage (%)<input style={inputStyle} type="number" min="0" max="100" step="0.1" value={defaulterPercent} onChange={e=>{setDefaulterPercent(e.target.value);setDefaulterStudentId('');}}/></label></div>
     <div style={{padding:12,border:'1px solid #e2e8f0',borderRadius:10,background:'#fff'}}> <b>Selected for Parent Follow-up: {followUpRows.length}</b><div className="muted" style={{fontSize:12,marginTop:4}}>केवल इस सूची के विद्यार्थियों के लिए Call & Remarks Follow-up होगा। Follow-up date remarks में सेव होगी। पूरी फीस जमा होने पर विद्यार्थी मौजूदा Defaulter सूची से अपने नियमों के अनुसार हटेगा और यहाँ से भी स्वतः बाहर हो जाएगा।</div></div>
     {todayFollowUps.length>0&&<div className="finance-card" style={{padding:12,border:'1px solid #f59e0b',background:'#fffbeb'}}><h4 style={{margin:'0 0 6px'}}>Today's / Overdue Parent Follow-ups · {todayFollowUps.length}</h4><p className="muted" style={{margin:'0 0 8px'}}>इन चुने हुए अभिभावकों से आज या पिछली तय तारीख पर दोबारा संपर्क करना है। यह Free in-app reminder है; SMS भेजने के लिए SMS बटन दबाकर मोबाइल में Send करना होगा।</p>{todayFollowUps.map(x=><div key={x.st.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,padding:'7px 0',borderTop:'1px solid #fde68a'}}><span><b>{x.st.name}</b> · {money(x.pending)} · {remarksForStudent(x.st)[0]?.followUpDate||'Due'}</span><button type="button" style={secondary} onClick={()=>openParentSms(x.st,x.pending)}>✉ SMS</button></div>)}</div>}
     <div style={statsGrid}><div className="finance-card"><small>Defaulter Students</small><h2>{allRows.length}</h2></div><div className="finance-card"><small>Total Pending</small><h2>{money(allRows.reduce((a,x)=>a+x.pending,0))}</h2></div><div className="finance-card"><small>Classes with Defaulters</small><h2>{groups.length}</h2></div></div>
     <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button style={secondary} onClick={()=>{const w=window.open('','_blank');if(!w)return;w.document.write(`<html><head><title>Fee Defaulter Report</title></head><body><h1>${escapeHtml(schoolName||'School')}</h1>${reportHtml}<script>window.onload=()=>window.print()<\/script></body></html>`);w.document.close();}}>PDF / Print</button><button style={secondary} onClick={()=>{const text=allRows.map(x=>`${x.st.className},${x.st.name},${x.st.admissionNo||''},${money(x.pending)},${x.percent.toFixed(1)}%`).join('\n');navigator.clipboard?.writeText(`Class,Student,Admission No,Pending,Pending %\n${text}`).then(()=>setMessage('Defaulter list copied.')).catch(()=>setError('Copy unavailable.'));}}>Copy List</button><button style={secondary} onClick={()=>{const text=allRows.map(x=>`${x.st.className} · ${x.st.name} · ${money(x.pending)} pending (${x.percent.toFixed(1)}%)`).join('\n');if(navigator.share)navigator.share({title:'Fee Defaulter List',text}).catch(()=>{});else navigator.clipboard?.writeText(text).then(()=>setMessage('List copied for sharing.'));}}>Share</button></div>
    </div>
    {groups.length?groups.map(group=><div key={group.cls} className="finance-card" style={{padding:13}}><h3 style={{marginTop:0}}>{getClassLabel(group.cls)} · {group.rows.length} Students</h3>{renderTable(['Student','Father Name','Mobile','Pending Fee','Pending %','Follow-up','Call & Remarks','Details'],group.rows.map(x=>[<button type="button" style={{...secondary,padding:'5px 8px'}} onClick={()=>setDefaulterStudentId(x.st.id)}>{x.st.name}</button>,x.st.fatherName||'—',x.st.phone||x.st.whatsapp||'—',money(x.pending),x.percent.toFixed(1)+'%',<label style={{display:'flex',alignItems:'center',gap:5,fontSize:12}}><input type="checkbox" checked={followUpIds.includes(x.st.id)} disabled={isTeacher||profile?.role!=='schooladmin'} onChange={e=>{const ids=new Set(followUpSettings.manualStudentIds||[]);if(e.target.checked)ids.add(x.st.id);else ids.delete(x.st.id);saveFollowUpSettings({...followUpSettings,manualStudentIds:[...ids]});}}/> {autoFollowUpIds.includes(x.st.id)?'Auto':'Manual'}</label>,followUpIds.includes(x.st.id)?parentCallPanel(x.st,x.pending):<small className="muted">Not selected for follow-up</small>,<button style={primary} onClick={()=>setDefaulterStudentId(x.st.id)}>View Details</button>]))}</div>):<p className="muted">No students have more than {pct}% applicable fees pending for {year}.</p>}
    {selected&&<div className="finance-card" style={{padding:14}}><div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 5px'}}>{selected.st.name}</h3><p className="muted">{getClassLabel(selected.st.className)} · Father: {selected.st.fatherName||'—'} · Mobile: {selected.st.phone||selected.st.whatsapp||'—'} · Admission: {selected.st.admissionNo||'—'}</p></div><button style={secondary} onClick={()=>setDefaulterStudentId('')}>Close</button></div>
     <div style={statsGrid}><div className="finance-card"><small>Applicable Fee</small><h3>{money(selected.applicable)}</h3></div><div className="finance-card"><small>Total Paid</small><h3 style={{color:'#15803d'}}>{money(selected.paidTotal)}</h3></div><div className="finance-card"><small>Pending</small><h3 style={{color:'#b91c1c'}}>{money(selected.pending)}</h3></div><div className="finance-card"><small>Pending %</small><h3>{selected.percent.toFixed(1)}%</h3></div></div>
     <h4>Category-wise Fee Details</h4>{renderTable(['Fee Category','Total Applicable','Paid','Unpaid / Pending','Status'],categorySummary(selected.st).map(x=>[x.name,money(x.total),money(x.paid),money(x.pending),x.pending<=0?'Paid':x.paid>0?'Partially Paid':'Unpaid']))}
     <h4>Monthly Fee History · April–March</h4>{renderTable(['Month','Applicable','Paid','Pending','Status','Payment Entries'],monthRows(selected.st).map(x=>[x.month,money(x.applicable),money(x.paidAmount),money(x.dueAmount),x.status,<button style={secondary} onClick={()=>{const entries=x.payments.map(p=>`${p.paymentDate||'Date not recorded'} · ${money(p.amount)} · ${p.paymentMode||'—'} · Receipt ${p.receiptNo||'—'}`).join('\n');alert(entries||'No payment entries recorded for this month.');}}>View Payments</button>]))}
     <h4>All Payment Transactions · {year}</h4>{renderTable(['Date','Fee Type','Months','Amount','Mode','Receipt'],selected.paidRows.map(p=>[p.paymentDate||'—',p.feeType||'—',p.months||'—',money(p.amount),p.paymentMode||'—',p.receiptNo||'—']))}
     <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}><button style={secondary} onClick={()=>duesCopy(selected.st,feeDueDetails(selected.st,year),monthRows(selected.st),year)}>Copy Student Details</button><button style={secondary} onClick={()=>duesShare(selected.st,feeDueDetails(selected.st,year),monthRows(selected.st),year)}>Share Student Details</button><button style={secondary} onClick={()=>duesPrint(selected.st,feeDueDetails(selected.st,year),monthRows(selected.st),year)}>Student PDF / Print</button></div>
    </div>}
    <p className="muted">Payment and pending figures are calculated from the existing student fee setup, fee structures, discounts and recorded feePayments for the selected academic session. This section does not create, edit or delete payment records.</p>
    {parentRemarkDialog}
   </div>;
  }
  if(active==='Student Ledger')return <div style={{display:'grid',gap:12}}>
   <div style={formGrid}>
    <label style={labelStyle}>Academic Year<select style={inputStyle} value={year} onChange={e=>{setYear(e.target.value);setLedgerStudentId('');}}>{ledgerYears.map(y=><option key={y}>{y}</option>)}</select></label>
    <label style={labelStyle}>Class<select style={inputStyle} value={ledgerClass} onChange={e=>{setLedgerClass(e.target.value);setLedgerStudentId('');}}><option>All Classes</option>{collectionClasses.map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></label>
    <label style={labelStyle}>Search Student<input style={inputStyle} value={ledgerSearch} onChange={e=>{const value=e.target.value;setLedgerSearch(value);const q=value.toLowerCase().trim();const matches=q?activeStudents.filter(st=>(ledgerClass==='All Classes'||String(st.className||'')===ledgerClass)&&`${st.name||''} ${st.admissionNo||''} ${st.rollNo||''} ${st.rollNumber||''} ${st.fatherName||''} ${st.phone||''} ${st.whatsapp||''} ${st.penNumber||''} ${st.aadhaarLast4||String(st.aadhaar||'').slice(-4)}`.toLowerCase().includes(q)):[];setLedgerStudentId(matches.length===1?matches[0].id:'');}} placeholder="Name / Admission No. / Roll No. / Father / Mobile / PEN / Aadhaar last 4"/><small className="muted">{ledgerSearch.trim()?`${ledgerCandidates.length} matching student(s). ${ledgerCandidates.length===1?'Student automatically selected.':'Select the correct student from the list.'}`:'Type student details to search.'}</small></label>
    <label style={labelStyle}>Select Student<select style={inputStyle} value={ledgerStudentId} onChange={e=>setLedgerStudentId(e.target.value)}><option value="">Select Student</option>{ledgerCandidates.map(st=><option key={st.id} value={st.id}>{st.name} · {st.className} · Adm: {st.admissionNo||'—'} · Father: {st.fatherName||'—'}</option>)}</select></label>
   </div>
   {ledgerStudent&&<div className="finance-card" style={{display:'grid',gap:10}}>
    <div><h3 style={{margin:'0 0 5px'}}>{ledgerStudent.name}</h3><div className="muted">Class: {ledgerStudent.className||'—'} · Admission No: {ledgerStudent.admissionNo||'—'} · Roll No: {ledgerStudent.rollNo||ledgerStudent.rollNumber||'—'}<br/>Father: {ledgerStudent.fatherName||'—'} · Mobile: {ledgerStudent.phone||ledgerStudent.whatsapp||'—'}</div></div>
    <div style={statsGrid}><div className="stat"><small>Total Paid · {year}</small><strong>{money(ledgerPayments.reduce((a,p)=>a+Number(p.amount||0),0))}</strong></div><div className="stat"><small>Remaining · {year}</small><strong>{money(ledgerDue?.grand||0)}</strong></div><div className="stat"><small>Payment Entries · {year}</small><strong>{ledgerPayments.length}</strong></div></div>
    {ledgerDue?.missingStructure?<p style={{color:'#b45309',fontWeight:700}}>Fee Setup Missing for {year}. Payment history is still available below.</p>:<><h4 style={{margin:'5px 0'}}>Month-wise Fee Status · {year}</h4>{renderTable(['Month','Fee Name','Status','Payment Date','Amount'],ledgerMonthlyStatus.map(x=>[x.month,x.feeName,x.status==='Paid'?<span style={{color:'#15803d',fontWeight:700}}>Paid ✓</span>:x.status==='Remaining'?<span style={{color:'#b91c1c',fontWeight:700}}>Remaining</span>:<span style={{color:'#94a3b8'}}>—</span>,x.paymentDate||'—',x.status==='Remaining'?money(x.amount):x.status==='Paid'?'Paid':'—']))}<h4 style={{margin:'5px 0'}}>Annual / One-time Pending Fees</h4>{renderTable(['Fee Name','Pending Amount'],ledgerDue.lines.filter(x=>x.month==='Annual / One-time').map(x=>[x.type,money(x.amount)]))}<div style={{display:'grid',gap:6,padding:12,background:'#f8fafc',borderRadius:8}}><div style={{display:'flex',justifyContent:'space-between'}}><span>Gross Pending Fees</span><b>{money(ledgerDue.gross??ledgerDue.grand)}</b></div>{ledgerDue.discountApplied>0&&<><div style={{display:'flex',justifyContent:'space-between',color:'#15803d'}}><span>Discount / Scholarship</span><b>-{money(ledgerDue.discountApplied)}</b></div><div style={{fontSize:12,color:'#64748b'}}>Discount applied for {ledgerStudent.name} · {year}. Monthly rows show original monthly charges.</div></>}<div style={{display:'flex',justifyContent:'space-between',fontWeight:800,fontSize:18,borderTop:'1px solid #cbd5e1',paddingTop:8}}><span>Net Remaining</span><strong>{money(ledgerDue.grand)}</strong></div></div>{ledgerDue.discountRecords?.length>0&&<><h4>Applied Discount / Scholarship</h4>{renderTable(['Student','Amount','Reason','Session'],ledgerDue.discountRecords.map(x=>[x.studentName||ledgerStudent.name,money(x.amount),x.reason||'—',x.academicYear||year]))}</>}</>}
    <h4 style={{margin:'5px 0'}}>Payment History · {year}</h4><p className="muted">Edit, Cancel and Refund require a reason and confirmation. Cancelled entries are excluded from paid totals. Refunds are stored as separate negative payment entries. Original values are retained in feePaymentAudit.</p>{renderTable(['Date','Fee Type','Months','Amount','Mode','Receipt','Correction'],ledgerPayments.map(p=>[p.paymentDate,p.feeType,p.months||'—',money(p.amount),p.paymentMode,p.receiptNo,<div style={{display:'flex',gap:5,flexWrap:'wrap'}}>{p.status==='cancelled'?<span style={{color:'#b91c1c',fontWeight:700}}>CANCELLED</span>:<><button style={secondary} onClick={()=>correctPayment(p)}>Edit</button><button style={secondary} onClick={()=>cancelPayment(p)}>Cancel</button><button style={secondary} onClick={()=>addRefund(p)}>Refund</button></>}</div>]))}
    <div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button style={secondary} onClick={ledgerShare}>Share</button><button style={secondary} onClick={ledgerCopy}>Copy</button><button style={secondary} onClick={ledgerPrint}>PDF Download / Page Setup</button><button style={secondary} onClick={ledgerPrint}>Print</button></div>
    <details><summary style={{cursor:'pointer',fontWeight:700}}>All Previous Sessions Payment History ({ledgerAllPayments.length})</summary>{renderTable(['Session','Date','Fee Type','Months','Amount','Mode','Receipt','Status'],ledgerAllPayments.map(p=>[p.academicYear||'—',p.paymentDate,p.feeType,p.months||'—',money(p.amount),p.paymentMode,p.receiptNo]))}</details>
   </div>}
  </div>;
  if(active==='Fee Receipts'){
   const receiptYears=[...new Set([year,...activePayments.map(p=>p.academicYear).filter(Boolean)])].sort((a,b)=>String(b).localeCompare(String(a)));
   const receiptClasses=['All Classes',...getClassOptionsWithLegacy([...students,...activePayments].map(item=>item.className)).map(item=>item.value)];
   const receiptRows=groupedReceiptPayments(activePayments).filter(p=>{
    const st=students.find(s=>s.id===p.studentId)||{};const cls=String(p.className||st.className||'').trim();
    const date=String(p.paymentDate||'').slice(0,10);
    const periodOK=receiptPeriod==='Daily'?date===receiptDay:receiptPeriod==='Monthly'?date.startsWith(receiptMonth):String(p.academicYear||'')===String(receiptYear)||(!p.academicYear&&date>=`${String(receiptYear).slice(0,4)}-04-01`&&date<=`${Number(String(receiptYear).slice(0,4))+1}-03-31`);
    const classOK=receiptClass==='All Classes'||cls===receiptClass;
    const hay=[p.receiptNo,p.studentName,p.admissionNo,p.rollNo,p.rollNumber,p.fatherName,p.phone,p.mobile,p.whatsapp,p.penNumber,p.aadhaarLast4,p.aadhaar,st.name,st.admissionNo,st.rollNo,st.rollNumber,st.fatherName,st.phone,st.mobile,st.whatsapp,st.penNumber,st.aadhaarLast4,st.aadhaar,cls,receiptItems(p).map(x=>x.feeType).join(' ')].join(' ').toLowerCase();
    return periodOK&&classOK&&hay.includes(search.toLowerCase().trim());
   });
   const receiptCollectionTotal=receiptRows.reduce((sum,p)=>sum+receiptTotal(p),0);
   const receiptExport=table(['Receipt','Date','Student','Class','Fee Type','Amount'],receiptRows.map(p=>[p.receiptNo,p.paymentDate,p.studentName,p.className||students.find(s=>s.id===p.studentId)?.className||'—',receiptItems(p).map(x=>x.feeType).join(' + '),money(receiptTotal(p))]));
   return <div style={{display:'grid',gap:12}}>
    <div className="finance-card" style={{display:'grid',gap:10}}><h3 style={{margin:0}}>Fee Receipts</h3>
     <div style={formGrid}><label style={labelStyle}>View By<select style={inputStyle} value={receiptPeriod} onChange={e=>setReceiptPeriod(e.target.value)}>{['Daily','Monthly','Yearly'].map(x=><option key={x}>{x}</option>)}</select></label>
      {receiptPeriod==='Daily'&&<label style={labelStyle}>Date<input style={inputStyle} type="date" value={receiptDay} onChange={e=>setReceiptDay(e.target.value)}/></label>}
      {receiptPeriod==='Monthly'&&<label style={labelStyle}>Month<input style={inputStyle} type="month" value={receiptMonth} onChange={e=>setReceiptMonth(e.target.value)}/></label>}
      {receiptPeriod==='Yearly'&&<label style={labelStyle}>Academic Year<select style={inputStyle} value={receiptYear} onChange={e=>setReceiptYear(e.target.value)}>{receiptYears.map(y=><option key={y} value={y}>{y}</option>)}</select></label>}
      <label style={labelStyle}>Class<select style={inputStyle} value={receiptClass} onChange={e=>setReceiptClass(e.target.value)}>{receiptClasses.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
     </div>
     <label style={labelStyle}>Search Receipt / Student<input style={inputStyle} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Receipt No. / Name / Admission No. / Roll No. / Father / Mobile / Aadhaar last 4 / PEN"/></label>
     <div style={statsGrid}><div className="stat"><small>Total Collection</small><strong>{money(receiptCollectionTotal)}</strong></div><div className="stat"><small>Total Receipts</small><strong>{receiptRows.length}</strong></div></div>
    </div>
    {renderTable(['Receipt','Date','Student','Class','Fee Type','Amount','View'],receiptRows.map(p=>[p.receiptNo,p.paymentDate,p.studentName,p.className||students.find(s=>s.id===p.studentId)?.className||'—',receiptItems(p).map(x=>x.feeType).join(' + '),money(receiptTotal(p)),<button style={secondary} onClick={()=>{setViewReceipt(p);setIncludeRemainingFees(false);}}>View Receipt</button>]))}
    {viewReceipt&&receiptCard(viewReceipt)}
    <div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button type="button" style={secondary} onClick={()=>shareReport('Fee Receipts',receiptExport)}>Share / Send All</button><button type="button" style={secondary} onClick={()=>navigator.clipboard?.writeText(receiptExport).then(()=>setMessage('Fee receipts copied.'))}>Copy All</button><button type="button" style={secondary} onClick={()=>printDoc('Fee Receipts',receiptExport)}>PDF / Print All</button></div>
   </div>;
  }
  if(active==='Discount & Scholarship')return <><form onSubmit={saveDiscount} style={formGrid}><label style={labelStyle}>Student<select style={inputStyle} value={discountStudent} onChange={e=>setDiscountStudent(e.target.value)}><option value="">Select Student</option>{students.map(s=><option value={s.id}>{s.name}</option>)}</select></label><label style={labelStyle}>Discount Amount<input style={inputStyle} type="number" min="1" required value={discountAmount} onChange={e=>setDiscountAmount(e.target.value)}/></label><label style={labelStyle}>Reason<input style={inputStyle} value={discountReason} onChange={e=>setDiscountReason(e.target.value)}/></label><button style={primary}>Save Discount</button></form>{renderTable(['Student','Admission No.','Class','Amount','Reason','Session'],discounts.map(x=>{const st=students.find(s=>s.id===x.studentId);return [x.studentName||st?.name||'—',x.admissionNo||st?.admissionNo||'—',x.className||st?.className||'—',money(x.amount),x.reason||'—',x.academicYear||'—'];}))}</>;
  if(active==='Expenses')return <div style={{display:'grid',gap:12}}>
   <div className="finance-card" style={{display:'grid',gap:10}}><h3 style={{margin:0}}>Expense History & Receipts</h3><input style={inputStyle} value={expenseSearch} onChange={e=>setExpenseSearch(e.target.value)} placeholder="Search expense / category / receipt no. / batch receipt / amount"/><div style={formGrid}><label style={labelStyle}>Period<select style={inputStyle} value={expensePeriod} onChange={e=>setExpensePeriod(e.target.value)}>{['All Time','Daily','Monthly','Yearly'].map(x=><option key={x}>{x}</option>)}</select></label>{expensePeriod==='Daily'&&<label style={labelStyle}>Date<input style={inputStyle} type="date" value={expenseDay} onChange={e=>setExpenseDay(e.target.value)}/></label>}{expensePeriod==='Monthly'&&<label style={labelStyle}>Month<input style={inputStyle} type="month" value={expenseMonth==='All Months'?'':expenseMonth} onChange={e=>setExpenseMonth(e.target.value)}/></label>}{expensePeriod==='Yearly'&&<label style={labelStyle}>Academic Year<select style={inputStyle} value={expenseYear} onChange={e=>setExpenseYear(e.target.value)}>{[...new Set(['All Years',year,...expenses.map(x=>x.academicYear).filter(Boolean)])].map(y=><option key={y}>{y}</option>)}</select></label>}</div><b>Total Expenses: {money(expenseMatches.reduce((a,x)=>a+Number(x.amount||0),0))}</b>
    {renderTable(['Date','Expense','Category','Amount','Receipt No.','Receipt / Actions'],expenseMatches.map(x=>[x.expenseDate,x.title,x.category||'Other',money(x.amount),x.receiptNo||'—',<div style={{display:'flex',gap:5,flexWrap:'wrap'}}><button type="button" style={secondary} onClick={()=>shareReport('Expense Receipt',expenseReceiptBody(x))}>Share / Send</button><button type="button" style={secondary} onClick={()=>navigator.clipboard?.writeText(`${schoolName||'School'}\nExpense Receipt: ${x.receiptNo}\n${x.title}\n${money(x.amount)}\nDate: ${x.expenseDate}`).then(()=>setMessage('Expense receipt copied.'))}>Copy</button><button type="button" style={secondary} onClick={()=>printDoc('Expense Receipt',expenseReceiptBody(x))}>PDF / Print</button><button type="button" style={secondary} onClick={()=>editExpense(x)}>Edit</button><button type="button" style={secondary} onClick={()=>cancelExpense(x)}>Cancel</button></div>]))}
    <div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button type="button" style={secondary} onClick={()=>shareReport('Expense Report',table(['Date','Expense','Category','Amount','Receipt'],expenseMatches.map(x=>[x.expenseDate,x.title,x.category||'Other',money(x.amount),x.receiptNo])))}>Share / Send All</button><button type="button" style={secondary} onClick={()=>printDoc('Expense Report',table(['Date','Expense','Category','Amount','Receipt'],expenseMatches.map(x=>[x.expenseDate,x.title,x.category||'Other',money(x.amount),x.receiptNo])))}>PDF / Print All</button></div>
   </div>
   <form onSubmit={saveExpense} style={{display:'grid',gap:12}}>
    <div style={formGrid}><label style={labelStyle}>Expense Date<input style={inputStyle} type="date" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)}/></label><div style={{alignSelf:'end'}}><button type="button" style={secondary} onClick={addExpenseDraft}>+ Add Another Expense</button></div></div>
    {expenseDrafts.map((x,i)=><div key={i} className="finance-card" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:9,alignItems:'end'}}><label style={labelStyle}>Expense Name<input style={inputStyle} required value={x.title} onChange={e=>updateExpenseDraft(i,'title',e.target.value)} placeholder="e.g. Electricity Bill"/></label><label style={labelStyle}>Category<select style={inputStyle} value={x.category} onChange={e=>updateExpenseDraft(i,'category',e.target.value)}>{['Salary','Electricity','Water','Rent','Stationery','Repair & Maintenance','Transport / Fuel','Cleaning','Computer','Other'].map(c=><option key={c}>{c}</option>)}</select></label><label style={labelStyle}>Amount<input style={inputStyle} type="number" min="1" required value={x.amount} onChange={e=>updateExpenseDraft(i,'amount',e.target.value)} placeholder="₹ Amount"/></label><button type="button" style={secondary} onClick={()=>removeExpenseDraft(i)}>Remove</button></div>)}
    <button style={primary}>Save {expenseDrafts.length>1?'All Expenses':'Expense'} & Create Receipt(s)</button>
   </form>
  </div>;
  const sessionStart=Number(String(year).slice(0,4));
  const sessionStartDate=`${sessionStart}-04-01`,sessionEndDate=`${sessionStart+1}-03-31`;
  const today=todayLocal();
  const currentDateLabel=new Date(`${today}T00:00:00`).toLocaleDateString('en-IN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});
  const dateInSelectedPeriod=date=>{
   const d=String(date||'');
   if(reportPeriod==='Daily')return d===reportDay;
   if(reportPeriod==='Monthly')return d.slice(0,7)===reportMonthKey;
   if(reportPeriod==='Yearly')return year==='All Years'||(d>=sessionStartDate&&d<=sessionEndDate);
   return Boolean(d&&d>=reportFrom&&d<=reportTo);
  };
  const reportPeriodPayments=activePayments.filter(p=>dateInSelectedPeriod(p.paymentDate));
  const reportFiltered=reportPeriodPayments.filter(p=>(reportClass==='All Classes'||String(p.className||'')===reportClass)&&(reportFeeType==='All Fee Types'||p.feeType===reportFeeType)&&(reportMode==='All Modes'||p.paymentMode===reportMode)&&(reportMonth==='All Months'||String(p.months||'').split(',').map(m=>m.trim()).includes(reportMonth))&&`${p.studentName||''} ${p.className||''} ${p.receiptNo||''} ${p.admissionNo||''} ${p.feeType||''} ${p.paymentMode||''} ${p.months||''}`.toLowerCase().includes(reportSearch.toLowerCase().trim()));
  const periodPaid=reportFiltered.reduce((a,p)=>a+Number(p.amount||0),0);
  const reportExpenses=expenses.filter(x=>x.status!=='cancelled'&&dateInSelectedPeriod(x.expenseDate));
  const expenseTotal=reportExpenses.reduce((a,x)=>a+Number(x.amount||0),0);
  const netBalance=periodPaid-expenseTotal;
  const paymentModes=['Cash','UPI','Bank','Online','Cheque'];
  const feeTypes=['Monthly School Fee','Monthly Van Fee','Admission Fee','Renewal Fee','Exam Fee','Other Fee'];
  const pct=(paid,due)=>due>0?Math.min(100,Math.round(paid/due*100)):paid>0?100:0;
  const bar=(paid,due)=>{const n=pct(paid,due);return <div style={{minWidth:90}}><div style={{height:8,background:'#fee2e2',borderRadius:20,overflow:'hidden'}}><div style={{height:'100%',width:`${n}%`,background:n>=75?'#16a34a':n>=40?'#eab308':'#dc2626',borderRadius:20}}/></div><small style={{fontWeight:700,color:n>=75?'#15803d':n>=40?'#a16207':'#b91c1c'}}>{n}%</small></div>;};
  const pendingBar=(pending,total)=>{const n=total>0?Math.min(100,Math.round(Number(pending||0)/Number(total||0)*100)):0;return <div style={{minWidth:90}}><div style={{height:8,background:'#e2e8f0',borderRadius:20,overflow:'hidden'}}><div style={{height:'100%',width:`${n}%`,background:n>=75?'#dc2626':n>=40?'#eab308':'#16a34a',borderRadius:20}}/></div><small style={{fontWeight:700,color:n>=75?'#b91c1c':n>=40?'#a16207':'#15803d'}}>{n}% pending</small></div>;};
  const studentMonthlyForReport=st=>{const saved=st.feeConfig||{};const matchesSaved=String(saved.academicYear||st.academicYear||'')===String(year);const structure=structures.find(x=>x.className===st.className&&x.academicYear===year);const source=matchesSaved?{monthlyFee:saved.monthlySchoolFee,vanFee:(saved.transportOpted===true||saved.transportOpted==='Yes'||st.transportOpted===true||st.transportOpted==='Yes')?(saved.monthlyVanFee??structure?.vanFee):0}:structure;if(!source)return [];const dueMonths=new Set(monthsDueThrough(year,st));const schoolPaid=new Set(paidMonthsFor(st.id,'Monthly School Fee',year));const vanPaid=new Set(paidMonthsFor(st.id,'Monthly Van Fee',year));const vanStart=vanStartMonthFor(st);const out=[];monthNames.forEach(month=>{const sr=Number(source.monthlyFee||0);if(sr>0){const status=schoolPaid.has(month)?'Paid':dueMonths.has(month)?'Remaining':'';out.push({month,feeName:'Monthly School Fee',status,amount:status==='Remaining'?sr:0,paymentDate:status==='Paid'?(paymentDateValue(paymentForMonth(st.id,'Monthly School Fee',year,month))||'—'):'—'});}const vr=Number(source.vanFee||0);if(vr>0&&monthIndex(month)>=monthIndex(vanStart)){const status=vanPaid.has(month)?'Paid':dueMonths.has(month)?'Remaining':'';out.push({month,feeName:'Monthly Van Fee',status,amount:status==='Remaining'?vr:0,paymentDate:status==='Paid'?(paymentDateValue(paymentForMonth(st.id,'Monthly Van Fee',year,month))||'—'):'—'});}});return out;};
  const reportStudentActions=st=>{const detail=feeDueDetails(st,year);const monthly=studentMonthlyForReport(st);const copy=async()=>{try{await navigator.clipboard.writeText(duesStudentText(st,detail,monthly,year));setMessage(`${st.name||'Student'} fee details copied.`);}catch(_){setMessage('Copy is not available in this browser.');}};const share=async()=>{const text=duesStudentText(st,detail,monthly,year);if(navigator.share){try{await navigator.share({title:`Fee Details - ${st.name||'Student'}`,text});}catch(_){}}else{copy();}};return <div style={{display:'flex',gap:5,flexWrap:'wrap'}}><button type="button" style={secondary} onClick={copy}>Copy</button><button type="button" style={secondary} onClick={share}>Share</button><button type="button" style={secondary} onClick={()=>duesPrint(st,detail,monthly,year)}>PDF / Page Setup</button></div>;};
  const yearSummary=activeStudents.map(st=>({st,d:feeDueDetails(st,year)})).filter(x=>!x.d.missingStructure);
  const yearPending=yearSummary.reduce((a,x)=>a+Number(x.d.grand||0),0);
  const yearCollected=activePayments.filter(p=>p.academicYear===year||( !p.academicYear&&String(p.paymentDate||'')>=sessionStartDate&&String(p.paymentDate||'')<=sessionEndDate)).reduce((a,p)=>a+Number(p.amount||0),0);
  const yearClassRows=collectionClasses.map(c=>{
   const classStudents=yearSummary.filter(x=>String(x.st.className||'')===c);
   const due=classStudents.reduce((a,x)=>a+Number(x.d.grand||0),0);
   const paidRows=activePayments.filter(p=>(p.academicYear===year||(!p.academicYear&&String(p.paymentDate||'')>=sessionStartDate&&String(p.paymentDate||'')<=sessionEndDate))&&String(p.className||'')===c);
   const schoolPaid=paidRows.filter(p=>p.feeType==='Monthly School Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   const vanPaid=paidRows.filter(p=>p.feeType==='Monthly Van Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   const totalPaid=paidRows.reduce((a,p)=>a+Number(p.amount||0),0);
   return {c,due,schoolPaid,vanPaid,totalPaid,remaining:due,pct:pct(totalPaid,totalPaid+due)};
  });
  const yearMonthlyRows=monthNames.map(m=>{
   let schoolDue=0,vanDue=0;
   yearSummary.forEach(({st})=>{
    const cfg=st.feeConfig||{};const structure=structures.find(x=>x.className===st.className&&x.academicYear===year);
    const schoolRate=Number(cfg.monthlySchoolFee??st.monthlySchoolFee??structure?.monthlyFee??0);
    const opted=cfg.transportOpted===true||cfg.transportOpted==='Yes'||st.transportOpted===true||st.transportOpted==='Yes';
    const vanRate=opted?Number(cfg.monthlyVanFee??st.monthlyVanFee??structure?.vanFee??0):0;
    const vanStart=monthIndex(vanStartMonthFor(st));
    if(monthIndex(m)<=monthIndex(monthsDueThrough(year,st).slice(-1)[0]||'')){schoolDue+=schoolRate;if(monthIndex(m)>=vanStart)vanDue+=vanRate;}
   });
   const mp=activePayments.filter(p=>(p.academicYear===year||(!p.academicYear&&String(p.paymentDate||'')>=sessionStartDate&&String(p.paymentDate||'')<=sessionEndDate))&&String(p.months||'').split(',').map(x=>x.trim()).includes(m));
   const schoolPaid=mp.filter(p=>p.feeType==='Monthly School Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   const vanPaid=mp.filter(p=>p.feeType==='Monthly Van Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   return {m,schoolDue,vanDue,schoolPaid,vanPaid,paid:schoolPaid+vanPaid,due:schoolDue+vanDue,remaining:Math.max(0,schoolDue+vanDue-schoolPaid-vanPaid)};
  });
  const byType=feeTypes.map(t=>{const paidAmt=reportFiltered.filter(p=>p.feeType===t).reduce((a,p)=>a+Number(p.amount||0),0);const dueAmt=yearSummary.reduce((a,x)=>a+x.d.lines.filter(l=>l.type===t||((t==='Monthly Van Fee')&&l.type==='Van Fee')).reduce((b,l)=>b+Number(l.amount||0),0),0);return {t,paidAmt,dueAmt,remaining:Math.max(0,dueAmt),percent:pct(paidAmt,paidAmt+dueAmt)};});
  const byMode=paymentModes.map(m=>[m,money(reportFiltered.filter(p=>String(p.paymentMode||'').toLowerCase()===m.toLowerCase()).reduce((a,p)=>a+Number(p.amount||0),0))]);
  const byClass=collectionClasses.map(c=>{
   const classRows=yearSummary.filter(x=>String(x.st.className||'')===c);
   const schoolDue=classRows.reduce((a,x)=>a+x.d.lines.filter(l=>l.type==='Monthly School Fee').reduce((b,l)=>b+Number(l.amount||0),0),0);
   const vanDue=classRows.reduce((a,x)=>a+x.d.lines.filter(l=>l.type==='Van Fee'||l.type==='Monthly Van Fee').reduce((b,l)=>b+Number(l.amount||0),0),0);
   const rows=reportFiltered.filter(p=>String(p.className||'')===c);
   const schoolPaid=rows.filter(p=>p.feeType==='Monthly School Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   const vanPaid=rows.filter(p=>p.feeType==='Monthly Van Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   const allYearRows=activePayments.filter(p=>(p.academicYear===year||(!p.academicYear&&String(p.paymentDate||'')>=sessionStartDate&&String(p.paymentDate||'')<=sessionEndDate))&&String(p.className||'')===c);
   const schoolYearPaid=allYearRows.filter(p=>p.feeType==='Monthly School Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   const vanYearPaid=allYearRows.filter(p=>p.feeType==='Monthly Van Fee').reduce((a,p)=>a+Number(p.amount||0),0);
   const schoolTotal=schoolYearPaid+schoolDue,vanTotal=vanYearPaid+vanDue;
   const totalDue=schoolTotal+vanTotal,totalPaid=schoolYearPaid+vanYearPaid,totalRemaining=schoolDue+vanDue;
   return {c,schoolDue,schoolPaid:schoolYearPaid,schoolRemaining:schoolDue,schoolTotal,schoolPercent:pct(schoolYearPaid,schoolTotal),vanDue,vanPaid:vanYearPaid,vanRemaining:vanDue,vanTotal,vanPercent:pct(vanYearPaid,vanTotal),totalDue,totalPaid,totalRemaining,totalPercent:pct(totalPaid,totalDue)};
  });
  const feeAlertByClass=collectionClasses.map(c=>{
   const rows=yearSummary.filter(x=>String(x.st.className||'')===c).map(({st,d})=>{
    const schoolRemaining=d.lines.filter(l=>l.type==='Monthly School Fee').reduce((a,l)=>a+Number(l.amount||0),0);
    const vanRemaining=d.lines.filter(l=>l.type==='Van Fee'||l.type==='Monthly Van Fee').reduce((a,l)=>a+Number(l.amount||0),0);
    const paid=activePayments.filter(p=>p.studentId===st.id&&(p.academicYear===year||(!p.academicYear&&String(p.paymentDate||'')>=sessionStartDate&&String(p.paymentDate||'')<=sessionEndDate))&&(p.feeType==='Monthly School Fee'||p.feeType==='Monthly Van Fee')).reduce((a,p)=>a+Number(p.amount||0),0);
    const remaining=schoolRemaining+vanRemaining,total=paid+remaining,remainingPercent=total>0?Math.round(remaining/total*100):0;
    return {st,schoolRemaining,vanRemaining,paid,remaining,total,remainingPercent};
   }).filter(x=>x.total>0&&x.remainingPercent>20);
   return {c,rows};
  }).filter(x=>x.rows.length);
  const monthlyRows=monthNames.map(m=>{const rows=reportFiltered.filter(p=>String(p.months||'').split(',').map(x=>x.trim()).includes(m));const school=rows.filter(p=>p.feeType==='Monthly School Fee').reduce((a,p)=>a+Number(p.amount||0),0);const van=rows.filter(p=>p.feeType==='Monthly Van Fee').reduce((a,p)=>a+Number(p.amount||0),0);const total=rows.reduce((a,p)=>a+Number(p.amount||0),0);const y=yearMonthlyRows.find(x=>x.m===m);return {m,school,van,total,due:y?.due||0,remaining:y?.remaining||0,percent:pct(y?.paid||0,y?.due||0)};});
  const pendingStudents=yearSummary.filter(x=>x.d.grand>0);
  const todayPayments=activePayments.filter(p=>String(p.paymentDate||'')===today);
  const todayTotal=todayPayments.reduce((a,p)=>a+Number(p.amount||0),0);
  const todayModes=paymentModes.map(m=>({m,total:todayPayments.filter(p=>String(p.paymentMode||'').toLowerCase()===m.toLowerCase()).reduce((a,p)=>a+Number(p.amount||0),0)}));
  const reportTableHtml=table(['Date','Student','Class','Admission No.','Fee Type','Months','Amount','Mode','Receipt'],reportFiltered.map(p=>[p.paymentDate,p.studentName,p.className,p.admissionNo,p.feeType,p.months||'—',money(p.amount),p.paymentMode,p.receiptNo]));
  const periodLabel=reportPeriod==='Daily'?reportDay:reportPeriod==='Monthly'?reportMonthKey:reportPeriod==='Yearly'?year:`${reportFrom} to ${reportTo}`;
  return <div style={{display:'grid',gap:12}}>
   <div className="finance-card" style={{padding:14,border:'1px solid #cbd5e1',borderRadius:12,background:'#fff'}}>
    <div style={{fontSize:13,color:'#64748b'}}>Today's Date</div><h2 style={{margin:'4px 0 12px'}}>{currentDateLabel}</h2>
    <label style={{...labelStyle,marginBottom:12}}>Academic Year<select style={inputStyle} value={year} onChange={e=>{setYear(e.target.value);setReportSearch('');}}>{[...new Set(['2026-27','2025-26','2024-25','2023-24',...activePayments.map(p=>p.academicYear).filter(Boolean),'All Years'])].map(x=><option key={x}>{x}</option>)}</select></label>
    <div style={{display:'flex',justifyContent:'space-between',gap:10,alignItems:'center',flexWrap:'wrap'}}><div><div style={{fontSize:13,color:'#64748b'}}>Today's Collection</div><div style={{fontSize:27,fontWeight:850,color:'#15803d'}}>{money(todayTotal)}</div></div><div style={{fontSize:12,color:'#64748b'}}>Payments: {todayPayments.length}</div></div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(105px,1fr))',gap:8,marginTop:10}}>{todayModes.map(x=><div key={x.m} style={{background:'#f8fafc',padding:9,borderRadius:8}}><small style={{color:'#64748b'}}>{x.m}</small><div style={{fontWeight:750}}>{money(x.total)}</div></div>)}</div>
   </div>
   <div className="finance-card" style={{padding:14,border:'1px solid #cbd5e1',borderRadius:12,background:'#f8fafc'}}>
    <h3 style={{margin:'0 0 10px'}}>Yearly Summary · {year}</h3>
    <div style={statsGrid}><div className="stat"><small>Year Collection</small><strong>{money(yearCollected)}</strong></div><div className="stat"><small>Estimated Remaining</small><strong>{money(yearPending)}</strong></div><div className="stat"><small>Students</small><strong>{yearSummary.length}</strong></div></div>
    <h4>Yearly Class-wise Summary</h4>{renderTable(['Class','School Fee Paid','Van Fee Paid','Total Paid','Total Due','Remaining','Progress'],yearClassRows.map(x=>[x.c,money(x.schoolPaid),money(x.vanPaid),money(x.totalPaid),money(x.totalPaid+x.due),money(x.due),bar(x.totalPaid,x.totalPaid+x.due)]))}
    <h4>Yearly Month-wise Summary</h4>{renderTable(['Month','School Due','School Paid','Van Due','Van Paid','Total Paid','Remaining','Progress'],yearMonthlyRows.map(x=>[x.m,money(x.schoolDue),money(x.schoolPaid),money(x.vanDue),money(x.vanPaid),money(x.paid),money(x.remaining),bar(x.paid,x.due)]))}
   </div>
   <h3 style={{margin:'8px 0 0'}}>Report Filters</h3>
   <div className="finance-card" style={{padding:14,border:'1px solid #cbd5e1',borderRadius:12}}>
    <label style={labelStyle}>Report Period<select style={inputStyle} value={reportPeriod} onChange={e=>setReportPeriod(e.target.value)}><option>Daily</option><option>Monthly</option><option>Yearly</option><option>Custom Date</option></select></label>
    {reportPeriod==='Daily'&&<label style={labelStyle}>Select Date<input style={inputStyle} type="date" value={reportDay} onChange={e=>setReportDay(e.target.value)}/></label>}
    {reportPeriod==='Monthly'&&<label style={labelStyle}>Select Month<input style={inputStyle} type="month" value={reportMonthKey} onChange={e=>setReportMonthKey(e.target.value)}/></label>}
    {reportPeriod==='Custom Date'&&<div style={formGrid}><label style={labelStyle}>From Date<input style={inputStyle} type="date" value={reportFrom} onChange={e=>setReportFrom(e.target.value)}/></label><label style={labelStyle}>To Date<input style={inputStyle} type="date" min={reportFrom} value={reportTo} onChange={e=>setReportTo(e.target.value)}/></label></div>}
    <div style={{fontSize:12,color:'#64748b',marginTop:6}}>Selected Report: {periodLabel}. All report tables and Payment Details below follow this period. Yearly Summary above always shows the complete selected academic year.</div>
   </div>
   <div style={statsGrid}><div className="stat"><small>Period Collection</small><strong>{money(periodPaid)}</strong></div><div className="stat"><small>Period Expenses</small><strong>{money(expenseTotal)}</strong></div><div className="stat"><small>Net Balance</small><strong style={{color:netBalance<0?'#b91c1c':'#15803d'}}>{money(netBalance)}</strong></div><div className="stat"><small>Payment Entries</small><strong>{reportFiltered.length}</strong></div><div className="stat"><small>Year Remaining</small><strong>{money(yearPending)}</strong></div></div>
   <div style={formGrid}><label style={labelStyle}>Class<select style={inputStyle} value={reportClass} onChange={e=>setReportClass(e.target.value)}><option>All Classes</option>{collectionClasses.map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></label><label style={labelStyle}>Month Tag<select style={inputStyle} value={reportMonth} onChange={e=>setReportMonth(e.target.value)}><option>All Months</option>{monthNames.map(m=><option key={m}>{m}</option>)}</select></label><label style={labelStyle}>Fee Type<select style={inputStyle} value={reportFeeType} onChange={e=>setReportFeeType(e.target.value)}><option>All Fee Types</option>{feeTypes.map(t=><option key={t}>{t}</option>)}</select></label><label style={labelStyle}>Payment Mode<select style={inputStyle} value={reportMode} onChange={e=>setReportMode(e.target.value)}><option>All Modes</option>{paymentModes.map(m=><option key={m}>{m}</option>)}</select></label></div>
   <input style={{...inputStyle,maxWidth:520}} value={reportSearch} onChange={e=>setReportSearch(e.target.value)} placeholder="Search student / admission / receipt / class / fee type / mode"/>
   <h3>Class-wise Fee Summary · {year}</h3>
   {byClass.map(x=>{
    const classStudentDetails=activeStudents.filter(st=>String(st.className||'')===x.c).map(st=>{
     const d=feeDueDetails(st,year);
     const lines=d.lines||[];
     const schoolRemaining=lines.filter(l=>l.type==='Monthly School Fee').reduce((a,l)=>a+Number(l.amount||0),0);
     const vanRemaining=lines.filter(l=>l.type==='Van Fee'||l.type==='Monthly Van Fee').reduce((a,l)=>a+Number(l.amount||0),0);
     const paid=activePayments.filter(p=>p.studentId===st.id&&(p.academicYear===year||(!p.academicYear&&String(p.paymentDate||'')>=sessionStartDate&&String(p.paymentDate||'')<=sessionEndDate)));
     const schoolPaid=paid.filter(p=>p.feeType==='Monthly School Fee').reduce((a,p)=>a+Number(p.amount||0),0);
     const vanPaid=paid.filter(p=>p.feeType==='Monthly Van Fee').reduce((a,p)=>a+Number(p.amount||0),0);
     const schoolTotal=schoolPaid+schoolRemaining,vanTotal=vanPaid+vanRemaining;
     return {st,schoolPaid,schoolRemaining,schoolTotal,vanPaid,vanRemaining,vanTotal,totalPaid:schoolPaid+vanPaid,totalRemaining:schoolRemaining+vanRemaining,total:schoolTotal+vanTotal};
    });
    const isExpanded=expandedReportClass===x.c;
    return <div key={x.c} className="finance-card" style={{padding:13,marginBottom:10,border:'1px solid #e2e8f0',borderRadius:10,background:'#fff'}}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}><h4 style={{margin:'0 0 10px'}}>Class {x.c}</h4><button type="button" onClick={()=>setExpandedReportClass(isExpanded?'':x.c)} style={{padding:'8px 13px',borderRadius:8,border:'1px solid #cbd5e1',background:isExpanded?'#e2e8f0':'#eff6ff',color:'#1d4ed8',fontWeight:700}}>{isExpanded?'Close Students':'Open Students'} ({classStudentDetails.length})</button></div>
     <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:10}}>
      <div style={{padding:10,background:'#f8fafc',borderRadius:8}}><b>School Fee</b><div>Total Fee: {money(x.schoolTotal)}</div><div>Paid: {money(x.schoolPaid)}</div><div>Remaining: {money(x.schoolRemaining)}</div>{bar(x.schoolPaid,x.schoolTotal)}</div>
      <div style={{padding:10,background:'#f8fafc',borderRadius:8}}><b>Van Fee</b><div>Total Fee: {money(x.vanTotal)}</div><div>Paid: {money(x.vanPaid)}</div><div>Remaining: {money(x.vanRemaining)}</div>{bar(x.vanPaid,x.vanTotal)}</div>
      <div style={{padding:10,background:'#f1f5f9',borderRadius:8}}><b>School + Van Total</b><div>Total Fee: {money(x.totalDue)}</div><div>Paid: {money(x.totalPaid)}</div><div>Remaining: {money(x.totalRemaining)}</div>{bar(x.totalPaid,x.totalDue)}</div>
     </div>
     {isExpanded&&<div style={{marginTop:12}}><h4>Class {x.c} · Student-wise Fee Details</h4>{renderTable(['Student','School Total','School Paid','School Remaining','Van Total','Van Paid','Van Remaining','Grand Total','Total Paid','Total Remaining','Actions'],classStudentDetails.map(v=>[v.st.name,money(v.schoolTotal),money(v.schoolPaid),money(v.schoolRemaining),money(v.vanTotal),money(v.vanPaid),money(v.vanRemaining),money(v.total),money(v.totalPaid),money(v.totalRemaining),reportStudentActions(v.st)]))}</div>}
    </div>;
   })}
   <h3>Students with More Than 20% Fees Pending · {year}</h3>
   <p className="muted">Class-wise list of students whose remaining School Fee + Van Fee is more than 20% of their total fees.</p>
   {feeAlertByClass.length?feeAlertByClass.map(group=><div key={group.c} className="finance-card" style={{padding:12,marginBottom:10,border:'1px solid #fecaca',borderRadius:10,background:'#fff'}}>
    <h4 style={{margin:'0 0 8px'}}>Class {group.c} · {group.rows.length} Students</h4>
    {renderTable(['Student','School Pending','Van Pending','Total Pending','Pending %','Actions'],group.rows.map(x=>[x.st.name,money(x.schoolRemaining),money(x.vanRemaining),money(x.remaining),pendingBar(x.remaining,x.total),reportStudentActions(x.st)]))}
   </div>):<p className="muted">No students have more than 20% fees pending.</p>}
   <h3>Month-wise Collection · {reportPeriod}</h3>{renderTable(['Month','School Due','School Paid','Van Due','Van Paid','Total Due','Total Paid','Remaining','Progress'],monthlyRows.map(x=>[x.m,money(yearMonthlyRows.find(y=>y.m===x.m)?.schoolDue||0),money(x.school),money(yearMonthlyRows.find(y=>y.m===x.m)?.vanDue||0),money(x.van),money(x.due),money(yearMonthlyRows.find(y=>y.m===x.m)?.paid||0),money(x.remaining),bar(yearMonthlyRows.find(y=>y.m===x.m)?.paid||0,x.due)]))}
   <h3>Fee Category-wise Collection · {reportPeriod}</h3>{renderTable(['Fee Category','Collected','Estimated Remaining','Progress'],byType.map(x=>[x.t,money(x.paidAmt),money(x.dueAmt),bar(x.paidAmt,x.paidAmt+x.dueAmt)]))}
   <h3>Payment Mode-wise Collection</h3>{renderTable(['Payment Mode','Collected'],byMode)}
   <h3>Pending Fees by Student · {year}</h3>{year==='All Years'?<p className="muted">Select one academic year to view estimated dues.</p>:renderTable(['Student','Class','Pending'],pendingStudents.map(x=>[x.st.name,x.st.className,money(x.d.grand)]))}
   <h3>Payment Details · {reportPeriod} ({periodLabel})</h3>{renderTable(['Date','Student','Class','Fee Type','Months','Amount','Mode','Receipt'],reportFiltered.map(p=>[p.paymentDate,p.studentName,p.className,p.feeType,p.months||'—',money(p.amount),p.paymentMode,p.receiptNo]))}
   <h3>Recorded Expenses · {reportPeriod}</h3>{renderTable(['Date','Expense','Amount'],reportExpenses.map(x=>[x.expenseDate,x.title,money(x.amount)]))}
   <div style={{display:'flex',gap:7,flexWrap:'wrap'}}><button style={secondary} onClick={()=>shareReport('Financial Report',reportTableHtml)}>Share</button><button style={secondary} onClick={()=>shareReport('Financial Report',reportTableHtml)}>Send</button><button style={secondary} onClick={()=>printDoc('Financial Report',`<h2>Period: ${periodLabel}</h2><p>Collection: ${money(periodPaid)} · Expenses: ${money(expenseTotal)} · Net Balance: ${money(netBalance)} · Year Remaining: ${money(yearPending)}</p>${table(['Class','School Fee Paid','Van Fee Paid','Total','Remaining'],byClass.map(x=>[x.c,money(x.school),money(x.van),money(x.total),money(x.remaining)]))}${table(['Month','School Paid','Van Paid','Total','Remaining'],monthlyRows.map(x=>[x.m,money(x.school),money(x.van),money(x.total),money(x.remaining)]))}${table(['Fee Category','Collected','Remaining'],byType.map(x=>[x.t,money(x.paidAmt),money(x.dueAmt)]))}${reportTableHtml}${table(['Date','Expense','Amount'],reportExpenses.map(x=>[x.expenseDate,x.title,money(x.amount)]))}`)}>PDF</button><button style={secondary} onClick={()=>printDoc('Financial Report',`<h2>Period: ${periodLabel}</h2><p>Collection: ${money(periodPaid)} · Expenses: ${money(expenseTotal)} · Net Balance: ${money(netBalance)} · Year Remaining: ${money(yearPending)}</p>${reportTableHtml}`)}>Print</button></div>
  </div>;
 };
 const formGrid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12,alignItems:'end',margin:'14px 0'};
 const statsGrid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:10,margin:'14px 0'};
 if(!schoolId)return <section className="workspace"><h2>{active}</h2><p>Please select one school from the top menu to manage its finance records.</p></section>;
 return <section className="workspace"><button className="back" onClick={onBack||(()=>window.dispatchEvent(new CustomEvent('smp-back-dashboard')))}>← Back</button><div className="section-head"><div><h2>{active}</h2><p>{schoolName} · Academic Session {year}</p></div><span>{loading?'Loading…':''}</span></div>{error&&<p style={{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8}}>{error}</p>}{message&&<p style={{color:'#166534',background:'#dcfce7',padding:10,borderRadius:8}}>{message}</p>}{panelBody()}</section>;
}
