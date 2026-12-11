const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {onDocumentUpdated}=require('firebase-functions/v2/firestore');
const admin=require('firebase-admin');
admin.initializeApp();
const db=admin.firestore();

function normalizePhone(value){
 const digits=String(value||'').replace(/\D/g,'');
 return digits.length===10?'91'+digits:digits;
}
function parentEmail(phone){return `parent${phone}@parents.schoolmanagerpro.app`;}
async function verifySchoolAdmin(request,schoolId){
 if(!request.auth)throw new HttpsError('unauthenticated','Please sign in.');
 const callerSnap=await db.collection('users').doc(request.auth.uid).get();
 const caller=callerSnap.data()||{};
 if(!['schooladmin','superadmin'].includes(caller.role))throw new HttpsError('permission-denied','Only School Admin can manage Parent accounts.');
 if(caller.role==='schooladmin'&&caller.schoolId!==schoolId)throw new HttpsError('permission-denied','You can manage only your own school.');
 const schoolSnap=await db.collection('schools').doc(schoolId).get();
 if(!schoolSnap.exists||schoolSnap.data().status!=='Active')throw new HttpsError('failed-precondition','The school is not active.');
 return caller;
}
async function syncParentTimetables(uid,schoolId,studentDocs){
 const linkedClasses=new Map();
 studentDocs.forEach(s=>{const d=s.data();const key=`${d.className||''}__${d.section||''}`;linkedClasses.set(key,{className:d.className||'',section:d.section||''});});
 for(const item of linkedClasses.values()){
  const snap=await db.collection('schoolTimetables').where('schoolId','==',schoolId).where('className','==',item.className).where('section','==',item.section).get();
  const updates=snap.docs.filter(d=>d.data().status==='Active');
  for(let i=0;i<updates.length;i+=400){const batch=db.batch();updates.slice(i,i+400).forEach(d=>batch.update(d.ref,{parentUids:admin.firestore.FieldValue.arrayUnion(uid)}));await batch.commit();}
 }
}

// Creates a parent login during admission, or links another child to an existing parent.
// The actual password is sent only to Firebase Authentication and is never written to Firestore.
exports.manageParentAccount=onCall(async(request)=>{
 const data=request.data||{};
 const {action='createOrUpdate',schoolId,password}=data;
 const phone=normalizePhone(data.phone);
 const studentIds=Array.isArray(data.studentIds)?[...new Set(data.studentIds.filter(id=>typeof id==='string'&&id.trim()).map(id=>id.trim()))]:[];
 if(typeof schoolId!=='string'||!schoolId)throw new HttpsError('invalid-argument','School is required.');
 const caller=await verifySchoolAdmin(request,schoolId);
 if(!/^(91)?[6-9]\d{9}$/.test(phone))throw new HttpsError('invalid-argument','Enter a valid 10-digit Indian parent mobile number.');
 if(typeof password!=='string'||password.length<6)throw new HttpsError('invalid-argument','Password must contain at least 6 characters.');
 if(!studentIds.length)throw new HttpsError('invalid-argument','Select at least one student.');
 const studentRefs=studentIds.map(id=>db.collection('students').doc(id));
 const studentSnaps=await Promise.all(studentRefs.map(ref=>ref.get()));
 if(studentSnaps.some(s=>!s.exists||s.data().schoolId!==schoolId))throw new HttpsError('failed-precondition','Every selected student must belong to this school.');
 // A single Parent Login must never silently take over children already
 // linked to different Parent accounts. Reject mixed or conflicting links.
 const existingParentUids=[...new Set(studentSnaps.map(s=>s.data().parentUid).filter(Boolean))];
 if(existingParentUids.length>1)throw new HttpsError('failed-precondition','Selected students are linked to different Parent accounts. Select children of the same parent or contact the School Admin.');
 let uid=data.parentUid||existingParentUids[0]||null;
 if(data.parentUid && existingParentUids.some(existingUid=>existingUid!==data.parentUid)){
  throw new HttpsError('permission-denied','One or more selected students are already linked to another Parent Login.');
 }
 const email=parentEmail(phone);
 let authUser=null;
 if(uid){
  try{authUser=await admin.auth().getUser(uid);}catch(_){throw new HttpsError('not-found','The linked Parent Login was not found. Contact support.');}
  const profileSnap=await db.collection('users').doc(uid).get();
  const profile=profileSnap.data()||{};
  if(profile.role!=='parent'||profile.schoolId!==schoolId)throw new HttpsError('permission-denied','This Parent Login does not belong to this school.');
  try{authUser=await admin.auth().updateUser(uid,{email,password,emailVerified:true,disabled:false});}
  catch(e){
   console.error('Parent Auth password reset failed:',{uid,schoolId,errorCode:e?.code||null,errorMessage:e?.message||String(e)});
   if(e.code==='auth/email-already-exists')throw new HttpsError('already-exists','This mobile number is already used by another Parent Login.');
   throw new HttpsError('internal','Could not reset Parent Login. '+(e?.message||'Unknown Firebase Authentication error.'));
  }
 }else{
  try{
   authUser=await admin.auth().getUserByEmail(email);uid=authUser.uid;
   const existingProfile=await db.collection('users').doc(uid).get();
   const existingData=existingProfile.data()||{};
   if(existingData.role!=='parent'||existingData.schoolId!==schoolId)throw new HttpsError('already-exists','This mobile number is already registered to another account or school. Contact the School Admin.');
   authUser=await admin.auth().updateUser(uid,{password,disabled:false,emailVerified:true});
  }catch(e){
   if(e instanceof HttpsError)throw e;
   if(e.code==='auth/user-not-found'){try{authUser=await admin.auth().createUser({email,password,emailVerified:true,disabled:false,displayName:'Parent'});uid=authUser.uid;}catch(createError){throw new HttpsError('internal','Could not create Parent Login. '+createError.message);}}
   else {
    console.error('Parent Auth account lookup/create failed:',{phone,schoolId,errorCode:e?.code||null,errorMessage:e?.message||String(e)});
    throw new HttpsError('internal','Could not find or create Parent Login. '+(e?.message||'Unknown Firebase Authentication error.'));
   }
  }
 }
 const batch=db.batch();
 batch.set(db.collection('users').doc(uid),{role:'parent',schoolId,schoolName:caller.schoolName||'',phone,displayName:'Parent',email,updatedAt:admin.firestore.FieldValue.serverTimestamp(),...(data.parentUid||studentSnaps.some(s=>s.data().parentUid)?{}:{createdAt:admin.firestore.FieldValue.serverTimestamp()})},{merge:true});
 const alreadyLinked=await db.collection('students').where('parentUid','==',uid).where('schoolId','==',schoolId).get();
 const updatesById=new Map(alreadyLinked.docs.map(studentDoc=>[studentDoc.id,studentDoc.ref]));
 studentRefs.forEach(ref=>updatesById.set(ref.id,ref));
 updatesById.forEach(ref=>batch.update(ref,{parentUid:uid,parentPhone:phone,parentEmail:email,parentLoginStatus:'Active',parentLinkedAt:admin.firestore.FieldValue.serverTimestamp()}));
 try{await batch.commit();}catch(e){if(!data.parentUid&&!studentSnaps.some(s=>s.data().parentUid)){try{await admin.auth().deleteUser(uid);}catch(_){}}throw new HttpsError('internal','Could not link the Parent Login to the selected student(s).');}
 // Timetable linking is supplementary. A missing Firestore composite index or
 // timetable query issue must not turn a successfully-created Parent login into
 // a failed admission save. Log the issue for later repair, but keep account setup successful.
 try{
  await syncParentTimetables(uid,schoolId,studentSnaps);
 }catch(syncError){
  console.error('Parent account created and linked, but timetable sync failed:',{
   uid,schoolId,studentIds,errorCode:syncError?.code||null,errorMessage:syncError?.message||String(syncError)
  });
 }
 return {uid,phone,linkedChildren:studentIds.length,action,timetableSync:'attempted'};
});

// School Admin only: reset a parent's password. No self-service reset is exposed to parents.
exports.resetParentPassword=onCall(async(request)=>{
 const {schoolId,parentUid,password}=request.data||{};
 if(typeof schoolId!=='string'||typeof parentUid!=='string'||typeof password!=='string'||password.length<6)throw new HttpsError('invalid-argument','School, Parent account and a password of at least 6 characters are required.');
 await verifySchoolAdmin(request,schoolId);
 const profileRef=db.collection('users').doc(parentUid);
 const profileSnap=await profileRef.get();
 const profile=profileSnap.data()||{};
 if(!profileSnap.exists||profile.role!=='parent'||profile.schoolId!==schoolId)throw new HttpsError('permission-denied','This Parent Login does not belong to your school.');
 const linkedStudents=await db.collection('students').where('parentUid','==',parentUid).where('schoolId','==',schoolId).limit(1).get();
 if(linkedStudents.empty)throw new HttpsError('failed-precondition','No student is currently linked to this Parent Login.');
 const phone=normalizePhone(profile.phone||(linkedStudents.docs[0].data().parentPhone||linkedStudents.docs[0].data().phone));
 if(phone.length<12||phone.length>15)throw new HttpsError('failed-precondition','Parent mobile number is missing. Edit the student admission form, enter the parent mobile number, and reset the password there.');
 const updates={password,disabled:false,email:parentEmail(phone)};
 await admin.auth().updateUser(parentUid,updates);
 await profileRef.set({...(phone.length>=12&&phone.length<=15?{phone,email:parentEmail(phone)}:{}),passwordResetAt:admin.firestore.FieldValue.serverTimestamp(),passwordResetBy:request.auth.uid},{merge:true});
 return {success:true};
});

// Legacy callable retained for existing deployments and old app versions.
exports.createParentAccount=onCall(async(request)=>{
 const {email,password,studentIds,schoolId}=request.data||{};
 if(!request.auth)throw new HttpsError('unauthenticated','Please sign in.');
 const callerSnap=await db.collection('users').doc(request.auth.uid).get();
 const caller=callerSnap.data()||{};
 if(!['schooladmin','superadmin'].includes(caller.role))throw new HttpsError('permission-denied','Only School Admin can create Parent accounts.');
 if(typeof email!=='string'||!email.includes('@')||typeof password!=='string'||password.length<6||!Array.isArray(studentIds)||!studentIds.length||typeof schoolId!=='string')throw new HttpsError('invalid-argument','Email, password, school and at least one child are required.');
 if(caller.role==='schooladmin'&&caller.schoolId!==schoolId)throw new HttpsError('permission-denied','You can manage only your own school.');
 const refs=studentIds.map(id=>db.collection('students').doc(id));const snaps=await Promise.all(refs.map(r=>r.get()));
 if(snaps.some(s=>!s.exists||s.data().schoolId!==schoolId))throw new HttpsError('failed-precondition','Every selected child must belong to this school.');
 let user;try{user=await admin.auth().createUser({email:email.trim().toLowerCase(),password,emailVerified:false});}catch(e){throw new HttpsError('already-exists',e.message);}
 const batch=db.batch();batch.set(db.collection('users').doc(user.uid),{role:'parent',schoolId,schoolName:caller.schoolName||'',email:email.trim().toLowerCase(),displayName:'Parent',createdAt:admin.firestore.FieldValue.serverTimestamp()});refs.forEach(ref=>batch.update(ref,{parentUid:user.uid,parentEmail:email.trim().toLowerCase(),parentLinkedAt:admin.firestore.FieldValue.serverTimestamp()}));
 try{await batch.commit();}catch(e){await admin.auth().deleteUser(user.uid);throw new HttpsError('internal','Could not link selected children. No account was retained.');}
 await syncParentTimetables(user.uid,schoolId,snaps);
 return {uid:user.uid,email:user.email,linkedChildren:studentIds.length};
});

// Disable normal accounts when a school becomes inactive. Only accounts
// disabled by this trigger are re-enabled on restore; manually disabled users
// remain disabled. Firestore data is never deleted.
exports.syncSchoolAccountAccess=onDocumentUpdated('schools/{schoolId}',async(event)=>{
 const before=event.data?.before?.data()||{};
 const after=event.data?.after?.data()||{};
 if(before.status===after.status)return null;
 const shouldDisable=after.status!=='Active';
 const users=await db.collection('users').where('schoolId','==',event.params.schoolId).get();
 for(const userDoc of users.docs){
  const profile=userDoc.data()||{};
  if(!['schooladmin','teacher','parent'].includes(profile.role))continue;
  try{
   const authUser=await admin.auth().getUser(userDoc.id);
   if(shouldDisable){
    if(!authUser.disabled){
     await admin.auth().updateUser(userDoc.id,{disabled:true});
     await userDoc.ref.set({schoolAccessDisabledBySystem:true,schoolAccessDisabledAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
    }
   }else if(profile.schoolAccessDisabledBySystem===true){
    await admin.auth().updateUser(userDoc.id,{disabled:false});
    await userDoc.ref.set({schoolAccessDisabledBySystem:admin.firestore.FieldValue.delete(),schoolAccessDisabledAt:admin.firestore.FieldValue.delete()},{merge:true});
   }
  }catch(error){
   if(error.code!=='auth/user-not-found')console.error('Could not sync school account access',userDoc.id,error);
  }
 }
 return null;
});


// Creates or resets a Teacher login using the same mobile-number/password
// pattern used by Parent accounts. Firebase Auth receives a private alias;
// the real mobile number remains in the teacher/user profile.
function teacherLoginEmail(phone){return `teacher${phone}@teachers.schoolmanagerpro.app`;}
exports.manageTeacherAccount=onCall(async(request)=>{
 const {schoolId,teacherId,password}=request.data||{};
 if(!request.auth)throw new HttpsError('unauthenticated','Please sign in.');
 if(typeof schoolId!=='string'||!schoolId||typeof teacherId!=='string'||!teacherId||typeof password!=='string'||password.length<6){
  throw new HttpsError('invalid-argument','School, Teacher and a password of at least 6 characters are required.');
 }
 const callerSnap=await db.collection('users').doc(request.auth.uid).get();
 const caller=callerSnap.data()||{};
 if(!['schooladmin','superadmin'].includes(caller.role))throw new HttpsError('permission-denied','Only School Admin can manage Teacher logins.');
 if(caller.role==='schooladmin'&&caller.schoolId!==schoolId)throw new HttpsError('permission-denied','You can manage Teachers only in your own school.');
 const schoolSnap=await db.collection('schools').doc(schoolId).get();
 if(!schoolSnap.exists||schoolSnap.data().status!=='Active')throw new HttpsError('failed-precondition','The school is not active.');
 const teacherRef=db.collection('teachers').doc(teacherId);
 const teacherSnap=await teacherRef.get();
 if(!teacherSnap.exists||teacherSnap.data().schoolId!==schoolId)throw new HttpsError('not-found','Teacher record does not belong to this school.');
 const teacher=teacherSnap.data();
 if(teacher.status!=='Active')throw new HttpsError('failed-precondition','Only an Active Teacher can have a login.');
 const phone=normalizePhone(teacher.phone);
 if(!/^(91)?[6-9]\d{9}$/.test(phone))throw new HttpsError('invalid-argument','Enter a valid 10-digit mobile number in the Teacher record first.');
 const email=teacherLoginEmail(phone);
 let uid=teacher.teacherAuthUid||null;
 let authUser=null;
 let created=false;
 try{
  if(uid){
   authUser=await admin.auth().getUser(uid);
   const existingProfileSnap=await db.collection('users').doc(uid).get();
   const existingProfile=existingProfileSnap.data()||{};
   if(!existingProfileSnap.exists||existingProfile.role!=='teacher'||existingProfile.schoolId!==schoolId||existingProfile.teacherId!==teacherId){
    throw new HttpsError('permission-denied','This Teacher record is linked to a different account. Contact support before changing it.');
   }
   authUser=await admin.auth().updateUser(uid,{email,password,emailVerified:true,disabled:false,displayName:teacher.name||'Teacher'});
  }else{
   try{
    authUser=await admin.auth().getUserByEmail(email);
    uid=authUser.uid;
    const existingProfileSnap=await db.collection('users').doc(uid).get();
    const existingProfile=existingProfileSnap.data()||{};
    if(!existingProfileSnap.exists||existingProfile.role!=='teacher'||existingProfile.schoolId!==schoolId||existingProfile.teacherId!==teacherId){
     throw new HttpsError('already-exists','This mobile number is already registered to another Teacher or account. Use a different number.');
    }
    authUser=await admin.auth().updateUser(uid,{password,disabled:false,emailVerified:true,displayName:teacher.name||'Teacher'});
   }catch(error){
    if(error instanceof HttpsError)throw error;
    if(error.code!=='auth/user-not-found')throw error;
    authUser=await admin.auth().createUser({email,password,emailVerified:true,disabled:false,displayName:teacher.name||'Teacher'});
    uid=authUser.uid;created=true;
   }
  }
  const batch=db.batch();
  batch.set(db.collection('users').doc(uid),{
   role:'teacher',teacherId,schoolId,schoolName:teacher.schoolName||schoolSnap.data().name||'',
   displayName:teacher.name||'Teacher',phone,email,contactEmail:teacher.email||'',
   updatedAt:admin.firestore.FieldValue.serverTimestamp(),
   ...(!teacher.teacherAuthUid?{createdAt:admin.firestore.FieldValue.serverTimestamp()}: {})
  },{merge:true});
  batch.update(teacherRef,{teacherAuthUid:uid,teacherLoginEmail:email,teacherLoginPhone:phone,loginLinkedAt:admin.firestore.FieldValue.serverTimestamp(),teacherLoginStatus:'Active',updatedAt:admin.firestore.FieldValue.serverTimestamp()});
  await batch.commit();
  return {success:true,uid,phone,teacherId,action:teacher.teacherAuthUid?'updated':'created'};
 }catch(error){
  if(created&&uid){try{await admin.auth().deleteUser(uid);}catch(cleanupError){console.error('Teacher Auth rollback failed',cleanupError);}}
  if(error instanceof HttpsError)throw error;
  if(error.code==='auth/email-already-exists')throw new HttpsError('already-exists','This mobile number is already used by another Teacher Login.');
  console.error('Teacher login create/update failed',{schoolId,teacherId,errorCode:error.code||null,errorMessage:error.message||String(error)});
  throw new HttpsError('internal','Could not create or update Teacher Login. '+(error.message||'Unknown error.'));
 }
});


function schoolAdminLoginEmail(phone){return `admin${phone}@admins.schoolmanagerpro.app`;}
// One-time migration for existing School Admin accounts: after their old
// email/password login succeeds, future logins use mobile number/password.
exports.migrateSchoolAdminLogin=onCall(async(request)=>{
 if(!request.auth)throw new HttpsError('unauthenticated','Please sign in first.');
 const uid=request.auth.uid;
 const profileRef=db.collection('users').doc(uid);
 const profileSnap=await profileRef.get();
 const profile=profileSnap.data()||{};
 if(!profileSnap.exists||profile.role!=='schooladmin'||typeof profile.schoolId!=='string')throw new HttpsError('permission-denied','Only a linked School Admin can migrate this login.');
 const schoolRef=db.collection('schools').doc(profile.schoolId);
 const schoolSnap=await schoolRef.get();
 if(!schoolSnap.exists||schoolSnap.data().status!=='Active'||schoolSnap.data().ownerUid!==uid)throw new HttpsError('failed-precondition','School Admin account is not approved or is not the registered school owner.');
 const phone=normalizePhone(profile.phone||schoolSnap.data().adminPhone||schoolSnap.data().phone);
 if(!/^(91)?[6-9]\d{9}$/.test(phone))throw new HttpsError('failed-precondition','A valid School Admin mobile number is required. Contact the App Owner to update it.');
 const email=schoolAdminLoginEmail(phone);
 try{
  const existing=await admin.auth().getUserByEmail(email);
  if(existing.uid!==uid)throw new HttpsError('already-exists','This mobile number is already linked to another School Admin account.');
 }catch(error){if(error instanceof HttpsError)throw error;if(error.code!=='auth/user-not-found')throw error;}
 await admin.auth().updateUser(uid,{email,emailVerified:true});
 const contactEmail=profile.contactEmail||profile.email||'';
 await profileRef.set({email,phone,contactEmail,updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 await schoolRef.set({adminPhone:phone,...(contactEmail?{contactEmail}: {})},{merge:true});
 return {success:true,phone,email};
});

// One-time migration for older email-based Teacher accounts. Password is
// unchanged; the authenticated account is moved to the mobile-derived alias.
exports.migrateTeacherLogin=onCall(async(request)=>{
 if(!request.auth)throw new HttpsError('unauthenticated','Please sign in first.');
 const uid=request.auth.uid;
 const profileRef=db.collection('users').doc(uid);
 const profileSnap=await profileRef.get();
 const profile=profileSnap.data()||{};
 if(!profileSnap.exists||profile.role!=='teacher'||typeof profile.teacherId!=='string'||typeof profile.schoolId!=='string')throw new HttpsError('permission-denied','Only a linked Teacher can migrate this login.');
 const teacherRef=db.collection('teachers').doc(profile.teacherId);
 const teacherSnap=await teacherRef.get();
 if(!teacherSnap.exists)throw new HttpsError('not-found','Teacher record not found.');
 const teacher=teacherSnap.data();
 if(teacher.schoolId!==profile.schoolId||teacher.teacherAuthUid!==uid||teacher.status!=='Active')throw new HttpsError('permission-denied','Teacher record is not active or linked to this account.');
 const schoolSnap=await db.collection('schools').doc(profile.schoolId).get();
 if(!schoolSnap.exists||schoolSnap.data().status!=='Active')throw new HttpsError('failed-precondition','School is not active.');
 const phone=normalizePhone(teacher.phone||profile.phone);
 if(!/^(91)?[6-9]\d{9}$/.test(phone))throw new HttpsError('failed-precondition','A valid Teacher mobile number is required. Ask the School Admin to update the Teacher record.');
 const email=teacherLoginEmail(phone);
 try{
  const existing=await admin.auth().getUserByEmail(email);
  if(existing.uid!==uid)throw new HttpsError('already-exists','This mobile number is already linked to another account. Ask the School Admin to update the number.');
 }catch(error){if(error instanceof HttpsError)throw error;if(error.code!=='auth/user-not-found')throw error;}
 await admin.auth().updateUser(uid,{email,emailVerified:true});
 const batch=db.batch();
 batch.set(profileRef,{email,phone,contactEmail:teacher.email||'',updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 batch.update(teacherRef,{teacherLoginEmail:email,teacherLoginPhone:phone,loginLinkedAt:admin.firestore.FieldValue.serverTimestamp(),teacherLoginStatus:'Active'});
 await batch.commit();
 return {success:true,phone,email};
});

// Secure Teacher student loader. Admin SDK bypasses client Firestore query-rule
// limitations, so this callable performs the complete authorization check first
// and returns only records from the teacher's own school and saved class grants.
function teacherClassKey(value){
 const raw=String(value||'').trim().toLowerCase().replace(/^class\s*/,'').trim();
 const grade=raw.match(/^(\d{1,2})(?:st|nd|rd|th)?(?:\s*(?:-|\/)?\s*(?:section\s*)?[a-z])?$/i);
 if(grade)return String(Number(grade[1]));
 // Treat a trailing section label as part of the same grade for names such as Nursery A.
 return raw.replace(/\s+(?:section\s*)?[a-z]$/i,'').replace(/\s+/g,'');
}
function teacherClassAliases(value){
 const raw=String(value||'').trim();
 const key=teacherClassKey(raw);
 if(!key)return [];
 const n=Number(key);
 if(Number.isInteger(n)&&n>=1&&n<=12){
  const suffix=n===1?'st':n===2?'nd':n===3?'rd':'th';
  return [...new Set([raw,String(n),`${n}${suffix}`,`Class ${n}`,`Class ${n}${suffix}`])];
 }
 return [raw];
}
function teacherHasViewGrant(config,teacher,record,moduleNames){
 const individual=record?.permissions||{};
 const roles=config.roles||config.rolePermissions||{};
 const role=roles.teacher||roles.Teacher||{};
 const legacy=teacher.permissions||{};
 for(const name of moduleNames){
  const userAction=individual[name]||{};
  const roleAction=role[name]||{};
  if(Object.prototype.hasOwnProperty.call(userAction,'View')){if(userAction.View===true)return true;continue;}
  if(Object.prototype.hasOwnProperty.call(roleAction,'View')){if(roleAction.View===true)return true;continue;}
  if(legacy[`${name}: View`]===true||legacy[name]===true)return true;
  if(name==='Admission'&&(legacy['Admission: Add']===true||legacy.Admission===true))return true;
 }
 return false;
}
exports.getTeacherStudents=onCall({timeoutSeconds:60,memory:'256MiB'},async(request)=>{
 const uid=request.auth?.uid;
 if(!uid)throw new HttpsError('unauthenticated','Please sign in again.');
 try{
  const userSnap=await db.collection('users').doc(uid).get();
  const userData=userSnap.data()||{};
  if(!userSnap.exists||userData.role!=='teacher'||typeof userData.schoolId!=='string'||!userData.schoolId||typeof userData.teacherId!=='string'||!userData.teacherId){
   throw new HttpsError('permission-denied','This account is not linked to an active Teacher profile.');
  }
  const [teacherSnap,schoolSnap,permissionSnap]=await Promise.all([
   db.collection('teachers').doc(userData.teacherId).get(),
   db.collection('schools').doc(userData.schoolId).get(),
   db.collection('schoolPermissions').doc(userData.schoolId).get()
  ]);
  if(!teacherSnap.exists)throw new HttpsError('permission-denied','Teacher profile was not found.');
  const teacher=teacherSnap.data()||{};
  if(teacher.teacherAuthUid!==uid||teacher.schoolId!==userData.schoolId||teacher.status!=='Active'){
   throw new HttpsError('permission-denied','Teacher profile is inactive or linked to another login.');
  }
  if(!schoolSnap.exists||schoolSnap.data()?.status!=='Active')throw new HttpsError('failed-precondition','School is not active.');

  const config=permissionSnap.exists?permissionSnap.data()||{}:{};
  const currentUsers=config.users&&typeof config.users==='object'?config.users:{};
  const legacyUsers=config.individualUsers&&typeof config.individualUsers==='object'?config.individualUsers:{};
  const candidates=[
   currentUsers[uid],legacyUsers[uid],currentUsers[userData.teacherId],legacyUsers[userData.teacherId],
   ...Object.entries(currentUsers).filter(([key])=>key===uid||key===userData.teacherId).map(([,value])=>value),
   ...Object.entries(legacyUsers).filter(([key])=>key===uid||key===userData.teacherId).map(([,value])=>value),
   ...Object.values(currentUsers),...Object.values(legacyUsers)
  ];
  const usable=record=>!!record&&typeof record==='object'&&(
   (record.permissions&&typeof record.permissions==='object')||Array.isArray(record.classAccess)
  );
  const record=candidates.find(r=>usable(r)&&(
   r.authUid===uid||r.uid===uid||r.teacherId===userData.teacherId||
   r===currentUsers[uid]||r===legacyUsers[uid]||r===currentUsers[userData.teacherId]||r===legacyUsers[userData.teacherId]
  ))||null;

  const assigned=Array.isArray(teacher.classes)?teacher.classes:[];
  // Only the School Admin's explicit individual class grant is authoritative.
  // Do not fall back to all assigned classes or stale teacher profile permissions.
  const saved=Array.isArray(record?.classAccess)?record.classAccess:[];
  const allowed=assigned.filter(c=>saved.some(x=>teacherClassKey(x)===teacherClassKey(c)));
  if(!allowed.length)return {students:[],allowedClasses:[],message:'No class access has been granted to this Teacher.'};
  if(!teacherHasViewGrant(config,teacher,record,['Students','Admission','Attendance','Fee Collection','Fee Status','Student Performance & Progress'])){
   throw new HttpsError('permission-denied','The School Admin has not granted View access to student records.');
  }

  // Query only by schoolId, then filter class access in trusted server code.
  // This avoids composite-index failures from per-alias className queries.
  const studentSnap=await db.collection('students').where('schoolId','==',userData.schoolId).get();
  const allowedKeys=new Set(allowed.map(teacherClassKey));
  const toCallableValue=value=>{
   if(value===null||value===undefined)return value;
   if(value instanceof admin.firestore.Timestamp)return value.toDate().toISOString();
   if(value instanceof Date)return value.toISOString();
   if(Array.isArray(value))return value.map(toCallableValue);
   if(typeof value==='object'){
    if(value instanceof admin.firestore.GeoPoint)return {latitude:value.latitude,longitude:value.longitude};
    if(value instanceof admin.firestore.DocumentReference)return value.path;
    const out={};
    for(const [key,item] of Object.entries(value))if(item!==undefined)out[key]=toCallableValue(item);
    return out;
   }
   return value;
  };
  const students=studentSnap.docs.flatMap(docSnap=>{
   const row=docSnap.data()||{};
   if(row.schoolId!==userData.schoolId||!allowedKeys.has(teacherClassKey(row.className)))return [];
   return [{id:docSnap.id,...toCallableValue(row)}];
  });
  return {students,allowedClasses:allowed};
 }catch(error){
  if(error instanceof HttpsError)throw error;
  console.error('getTeacherStudents failed',{
   uid,
   errorCode:error?.code||null,
   errorMessage:error?.message||String(error),
   stack:error?.stack||null
  });
  throw new HttpsError('internal','Teacher student service failed while reading school or student data. Check the getTeacherStudents Cloud Function logs.');
 }
});
