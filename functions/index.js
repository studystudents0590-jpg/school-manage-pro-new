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
