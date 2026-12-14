import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { 
    getAuth, 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword,
    onAuthStateChanged, 
    signOut,
    updateProfile 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    getFirestore, 
    doc, 
    setDoc, 
    getDoc,
    updateDoc,
    deleteDoc,
    collection, 
    getDocs, 
    addDoc, 
    query, 
    where,
    orderBy, 
    onSnapshot, 
    serverTimestamp,
    runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBdOV7EbK3B1rIPuZwwlmWcRQgqhll2fWE",
    authDomain: "engineer-cbfad.firebaseapp.com",
    projectId: "engineer-cbfad",
    storageBucket: "engineer-cbfad.firebasestorage.app",
    messagingSenderId: "685427224388",
    appId: "1:685427224388:web:aa03e638dc4557889b7111",
    measurementId: "G-W17VS88H4H"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Helper function to prevent XSS
function escapeHTML(str) {
    if (!str) return '';
    return String(str).replace(/[&<>"']/g, function(m) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m];
    });
}

// Global state variables
let currentUserSubscriptions = [];
let pendingCourseAfterLogin = null;
let announcementData = null;
let siteSettings = {
    vodafoneNumber: "01069343051",
    telegramLink: "https://t.me/201069343051",
    whatsappLink: "https://wa.me/201069343051"
};

// SIDEBAR TOGGLE LOGIC
const openSidebarBtn = document.getElementById("openSidebarBtn");
const closeSidebarBtn = document.getElementById("closeSidebarBtn");
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");

function toggleSidebar() {
    sidebar.classList.toggle("active");
    sidebarOverlay.classList.toggle("active");
}

openSidebarBtn.onclick = toggleSidebar;
closeSidebarBtn.onclick = toggleSidebar;
sidebarOverlay.onclick = toggleSidebar;

// DOM ELEMENTS
const loginButton = document.getElementById("loginButton");
const loginModal = document.getElementById("loginModal");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const toggleAuthMode = document.getElementById("toggleAuthMode");
const authTitle = document.getElementById("authTitle");
const authName = document.getElementById("authName");
const authPhone = document.getElementById("authPhone");

const adminModalBtn = document.getElementById("adminModalBtn");
const adminAuthModal = document.getElementById("adminAuthModal");
const adminAuthForm = document.getElementById("adminAuthForm");
const adminPassInput = document.getElementById("adminPassInput");
const adminAuthMessage = document.getElementById("adminAuthMessage");
const adminPanelModal = document.getElementById("adminPanelModal") || document.getElementById("adminPanel");
const closeAdminPanel = document.getElementById("closeAdminPanel");

const adminSettingsForm = document.getElementById("adminSettingsForm");
const adminAnnouncementForm = document.getElementById("adminAnnouncementForm");
const clearAnnouncementBtn = document.getElementById("clearAnnouncementBtn");
const addCourseForm = document.getElementById("addCourseForm");
const courseTypeSelect = document.getElementById("courseType");
const coursePriceInput = document.getElementById("coursePrice");

// تجهيز لوجو الكورس كـ Data URL بدون Firebase Storage.
// مهم: لا نستخدم FileReader هنا؛ نعتمد على Object URL ثم Canvas.
// هذا يتفادى مشكلة FILE_READ_ERROR التي كانت تظهر على بعض أجهزة Android/localhost.
function compressCourseLogo(file, maxSize = 700, quality = 0.78){
    return new Promise((resolve, reject) => {
        if(!file || !file.type || !file.type.startsWith("image/")){
            reject(new Error("ملف لوجو الكورس يجب أن يكون صورة."));
            return;
        }

        const objectUrl = URL.createObjectURL(file);
        const img = new Image();

        const cleanup = () => {
            try{ URL.revokeObjectURL(objectUrl); }catch(e){}
        };

        img.onload = () => {
            try{
                let width = img.naturalWidth || img.width;
                let height = img.naturalHeight || img.height;

                if(!width || !height){
                    cleanup();
                    reject(new Error("تعذر قراءة أبعاد صورة الكورس."));
                    return;
                }

                const scale = Math.min(1, maxSize / Math.max(width, height));
                width = Math.max(1, Math.round(width * scale));
                height = Math.max(1, Math.round(height * scale));

                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;

                const ctx = canvas.getContext("2d", {alpha:false});
                if(!ctx){
                    cleanup();
                    reject(new Error("المتصفح لا يدعم معالجة صورة الكورس."));
                    return;
                }

                // خلفية بيضاء بسيطة ثم الصورة كاملة بدون قص.
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);

                // JPEG مضغوط لتقليل حجم مستند Firestore.
                let dataUrl = canvas.toDataURL("image/jpeg", quality);

                // أمان إضافي حتى لا نتجاوز حد حجم مستند Firestore.
                if(dataUrl.length > 850000){
                    dataUrl = canvas.toDataURL("image/jpeg", 0.62);
                }

                if(dataUrl.length > 950000){
                    dataUrl = canvas.toDataURL("image/jpeg", 0.50);
                }

                if(dataUrl.length > 950000){
                    cleanup();
                    reject(new Error("صورة الكورس كبيرة جدًا بعد الضغط. اختر صورة أخرى أصغر."));
                    return;
                }

                cleanup();
                resolve(dataUrl);
            }catch(err){
                cleanup();
                reject(new Error("تعذر تجهيز صورة الكورس: " + (err.message || err)));
            }
        };

        img.onerror = () => {
            cleanup();
            reject(new Error("تعذر فتح صورة الكورس على الجهاز."));
        };

        img.src = objectUrl;
    });
}

const courseLogoInput = document.getElementById("courseLogo");
const courseLogoPreview = document.getElementById("courseLogoPreview");


const addProjectBtn = document.getElementById("addProjectBtn");
const projectModal = document.getElementById("projectModal");
const addProjectForm = document.getElementById("addProjectForm");

const paymentModal = document.getElementById("paymentModal");
const paymentForm = document.getElementById("paymentForm");

const evalModal = document.getElementById("evalModal");
const evalForm = document.getElementById("evalForm");

let isSignUp = false;

// Dynamic Price Input Toggle
if(courseTypeSelect) courseTypeSelect.onchange = () => {
    if(courseTypeSelect.value === "paid") {
        coursePriceInput.style.display = "block";
        coursePriceInput.required = true;
    } else {
        coursePriceInput.style.display = "none";
        coursePriceInput.required = false;
    }
};

let selectedCourseLogoDataUrl = "";
let courseLogoObjectUrl = "";
let courseLogoProcessingPromise = null;

if(courseLogoInput) courseLogoInput.onchange = () => {
    const file = courseLogoInput.files && courseLogoInput.files[0];

    selectedCourseLogoDataUrl = "";
    courseLogoProcessingPromise = null;

    if(courseLogoObjectUrl){
        try{ URL.revokeObjectURL(courseLogoObjectUrl); }catch(e){}
        courseLogoObjectUrl = "";
    }

    if(!file){
        courseLogoPreview.removeAttribute("src");
        courseLogoPreview.classList.remove("active");
        return;
    }

    if(!file.type || !file.type.startsWith("image/")){
        alert("من فضلك اختر ملف صورة فقط.");
        courseLogoInput.value="";
        courseLogoPreview.classList.remove("active");
        return;
    }

    // المعاينة تستخدم Object URL ولا تعيد قراءة الملف بـ FileReader.
    courseLogoObjectUrl = URL.createObjectURL(file);
    courseLogoPreview.src = courseLogoObjectUrl;
    courseLogoPreview.classList.add("active");

    // نجهز النسخة المضغوطة مرة واحدة فقط عند اختيار الصورة.
    courseLogoProcessingPromise = compressCourseLogo(file)
        .then(dataUrl => {
            selectedCourseLogoDataUrl = dataUrl;
            return dataUrl;
        })
        .catch(err => {
            selectedCourseLogoDataUrl = "";
            throw err;
        });
};

/* ================= FULL-STACK COMPREHENSIVE COURSES ROADMAP ================= */
const fullStackRoadmap = [
    // الكورسات اللي ملهاش قائمة تشغيل رسمية على قناة Elzero، فبتفتح على يوتيوب.
    { id: "fs_react", title: "إطار العمل المتقدم - React.js", lang: "React", desc: "بناء واجهات المستخدم الحديثة المعتمدة على Component Architecture وتطبيقات SPA.", type: "free", price: "0", link: "https://www.youtube.com/results?search_query=Elzero+Web+School+React+JS+playlist" },
    { id: "fs_next", title: "إطار عمل الإنتاج - Next.js", lang: "Next.js", desc: "احتراف Server-Side Rendering (SSR), Static Site Generation ورفع أداء المحركات SEO.", type: "free", price: "0", link: "https://www.youtube.com/results?search_query=Elzero+Web+School+Next.js+playlist" },
    { id: "fs_tailwind", title: "تنسيق السرعة العالية - Tailwind CSS", lang: "Tailwind", desc: "بناء الواجهات بسرعة استثنائية باستخدام Utility-first CSS Framework.", type: "free", price: "0", link: "https://www.youtube.com/results?search_query=Elzero+Web+School+Tailwind+CSS+playlist" },
    { id: "fs_node", title: "مسار الباك إند - Node.js & Express.js", lang: "Node.js", desc: "بناء الخوادم السريعة جداً والـ RESTful APIs والتعامل مع السيرفرات بـ JS.", type: "free", price: "0", link: "https://www.youtube.com/results?search_query=Elzero+Web+School+Node.js+playlist" },
    { id: "fs_django", title: "تطوير الويب الـ Full-Stack - Python Django", lang: "Django", desc: "بناء تطبيقات ومواقع كاملة باستخدام قوة وسرعة إطار عمل Django.", type: "free", price: "0", link: "https://www.youtube.com/results?search_query=Elzero+Web+School+Django+Python+playlist" }
];

/* LOAD SETTINGS & GROUPS */
async function loadSiteSettings() {
    try {
        const docRef = doc(db, "settings", "general");
        const docSnap = await getDoc(docRef);
        if(docSnap.exists()) {
            siteSettings = { ...siteSettings, ...docSnap.data() };
        }
    } catch(e) { console.warn("Using default settings", e); }
    
    // Update Vodafone Cash UI display
    const vfDisplay = document.getElementById("vodafoneNumberDisplay");
    if(vfDisplay) vfDisplay.textContent = siteSettings.vodafoneNumber;
    const vfInput = document.getElementById("adminVodafoneInput");
    const tgInput = document.getElementById("adminTelegramInput");
    const waInput = document.getElementById("adminWhatsappInput");
    if(vfInput) vfInput.value = siteSettings.vodafoneNumber;
    if(tgInput) tgInput.value = siteSettings.telegramLink;
    if(waInput) waInput.value = siteSettings.whatsappLink;
    
    loadStudentGroups();
}

function loadStudentGroups(){
    if(!document.getElementById("studentGroupsContainer")) return;
    const container = document.getElementById("studentGroupsContainer");
    container.innerHTML = `
        <div class="card">
            <h3 style="color:#d9ad55;">جروب التليجرام الرسمي 🚀</h3>
            <p>انضم لمناقشة التكليفات والدعم الفني المباشر واستقبال التنبيهات.</p>
            <a href="${siteSettings.telegramLink}" target="_blank" class="btn btn-gold" style="margin-top:15px; text-align:center;">انضمام للتليجرام ✈️</a>
        </div>
        <div class="card">
            <h3 style="color:#72efdd;">مجتمع الواتساب 🟢</h3>
            <p>لتلقي الإشعارات والمسارات البرمجية أولاً بأول.</p>
            <a href="${siteSettings.whatsappLink}" target="_blank" class="btn btn-gold" style="margin-top:15px; text-align:center;">انضمام للواتساب 💬</a>
        </div>
    `;
}

/* ================= PINNED ANNOUNCEMENT ================= */
function parseDateValue(value){
    if(!value) return null;
    // Support normal ISO/date values and Firestore Timestamp values.
    if(value && typeof value.toDate === "function"){
        try {
            const d=value.toDate();
            return Number.isNaN(d.getTime()) ? null : d;
        } catch(e) {}
    }
    if(value && typeof value.seconds === "number"){
        const d=new Date(value.seconds*1000);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

function getAnnouncementDismissKey(data){
    if(!data) return "";
    return "codeverse_announcement_dismissed_" + [data.message||"",data.startAt||"",data.endAt||""].join("|");
}

function renderAnnouncement(data){
    const banner=document.getElementById("announcementBanner");
    const text=document.getElementById("announcementText");
    const meta=document.getElementById("announcementMeta");
    const closeBtn=document.getElementById("announcementCloseBtn");
    if(!banner||!text) return;

    if(!data || !String(data.message||"").trim()){
        banner.classList.remove("active");
        return;
    }

    const now=new Date();
    const start=parseDateValue(data.startAt);
    const end=parseDateValue(data.endAt);

    if((start && now < start) || (end && now > end)){
        banner.classList.remove("active");
        return;
    }

    const dismissKey=getAnnouncementDismissKey(data);
    try{
        if(dismissKey && localStorage.getItem(dismissKey)==="1"){
            banner.classList.remove("active");
            return;
        }
    }catch(e){}

    text.textContent=String(data.message).trim();
    meta.textContent=end ? `📌 الرسالة مثبتة حتى ${end.toLocaleString("ar-EG")}` : "📌 رسالة مثبتة من إدارة المنصة";
    banner.classList.add("active");

    /* على الموبايل الرسالة الطويلة بتتقص لـ3 سطور وزرار «اقرأ المزيد» بيفتحها،
       عشان البانر مياكلش أول شاشة. */
    const toggleBtn=document.getElementById("announcementToggle");
    if(toggleBtn){
        const isMobile=window.matchMedia("(max-width:600px)").matches;
        const isLong=String(text.textContent||"").trim().length>110;
        text.classList.remove("collapsed");
        toggleBtn.hidden=!(isMobile && isLong);
        if(isMobile && isLong){
            text.classList.add("collapsed");
            toggleBtn.textContent="اقرأ المزيد ▾";
            toggleBtn.onclick=()=>{
                const collapsed=text.classList.toggle("collapsed");
                toggleBtn.textContent=collapsed ? "اقرأ المزيد ▾" : "أقل ▴";
            };
        }else{
            toggleBtn.onclick=null;
        }
    }

    if(closeBtn){
        closeBtn.onclick=()=>{
            try{ if(dismissKey) localStorage.setItem(dismissKey,"1"); }catch(e){}
            banner.classList.remove("active");
        };
    }
}

function scheduleAnnouncementRefresh(data){
    if(!data) return;
    const start=parseDateValue(data.startAt);
    const end=parseDateValue(data.endAt);
    const nowMs=Date.now();
    const timers=[];
    if(start && start.getTime()>nowMs) timers.push(start.getTime()-nowMs+250);
    if(end && end.getTime()>nowMs) timers.push(end.getTime()-nowMs+250);
    if(timers.length){
        const delay=Math.min(Math.min(...timers),2147483647);
        setTimeout(()=>renderAnnouncement(data),delay);
    }
}

let announcementUnsubscribe=null;

async function loadAnnouncement(){
    try{
        const announcementRef=doc(db,"settings","announcement");
        const snap=await getDoc(announcementRef);
        announcementData=snap.exists()?snap.data():null;
        renderAnnouncement(announcementData);
        scheduleAnnouncementRefresh(announcementData);

        // Keep the homepage synchronized when the admin changes the pinned message.
        if(!announcementUnsubscribe){
            announcementUnsubscribe=onSnapshot(announcementRef,(liveSnap)=>{
                announcementData=liveSnap.exists()?liveSnap.data():null;
                renderAnnouncement(announcementData);

                scheduleAnnouncementRefresh(announcementData);
            },(error)=>{
                console.warn("تعذر متابعة الرسالة المثبتة",error);
            });
        }
    }catch(e){
        console.warn("تعذر تحميل الرسالة المثبتة",e);
        const msg=document.getElementById("announcementAdminMessage");
        if(msg) msg.textContent="تعذر تحميل الرسالة المثبتة: "+e.message;
    }
}

if(adminAnnouncementForm) adminAnnouncementForm.onsubmit=async(e)=>{
    e.preventDefault();
    const message=document.getElementById("announcementInput").value.trim();
    const start=document.getElementById("announcementStart").value;
    const end=document.getElementById("announcementEnd").value;
    const msg=document.getElementById("announcementAdminMessage");
    if(!message){msg.textContent="اكتب الرسالة أولاً.";return;}
    if(!end){msg.textContent="حدد وقت انتهاء الرسالة.";return;}
    const startDate=start?new Date(start):new Date();
    const endDate=new Date(end);
    if(Number.isNaN(endDate.getTime()) || endDate<=startDate){msg.textContent="وقت الانتهاء يجب أن يكون بعد وقت البداية.";return;}
    try{
        const announcementPayload={
            message,
            startAt:startDate.toISOString(),
            endAt:endDate.toISOString(),
            updatedAt:serverTimestamp()
        };
        await setDoc(doc(db,"settings","announcement"),announcementPayload);
        announcementData=announcementPayload;
        try{ localStorage.removeItem(getAnnouncementDismissKey(announcementData)); }catch(e){}
        renderAnnouncement(announcementData);
        msg.textContent="تم تثبيت الرسالة وحفظ مدتها بنجاح، وستظهر في الواجهة الرئيسية فوراً ✅";
        await loadAnnouncement();
    }catch(err){msg.textContent="حدث خطأ: "+err.message;}
};

if(clearAnnouncementBtn) clearAnnouncementBtn.onclick=async()=>{
    if(!confirm("إزالة الرسالة المثبتة الحالية؟")) return;
    try{
        await setDoc(doc(db,"settings","announcement"),{message:"",startAt:null,endAt:null,updatedAt:serverTimestamp()});
        document.getElementById("announcementInput").value="";
        document.getElementById("announcementStart").value="";
        document.getElementById("announcementEnd").value="";
        document.getElementById("announcementAdminMessage").textContent="تمت إزالة الرسالة الحالية.";
        renderAnnouncement(null);
    }catch(err){alert("حدث خطأ: "+err.message);}
};

/* الرسالة المثبتة بتظهر في الصفحة الرئيسية بس، فمفيش داعي نقراها في باقي الصفحات */
if(document.getElementById("announcementBanner")) loadAnnouncement();

/* ================= LIVE PLATFORM STUDENTS COUNTER ================= */
const PLATFORM_INITIAL_STUDENTS = 2115;
const platformStudentsCountEl = document.getElementById("platformStudentsCount");

function renderPlatformStudentsCount(value){
    if(!platformStudentsCountEl) return;
    const safeValue = Math.max(PLATFORM_INITIAL_STUDENTS, Number(value) || PLATFORM_INITIAL_STUDENTS);
    if(platformStudentsCountEl){
        platformStudentsCountEl.textContent = safeValue.toLocaleString("en-US");
    }
}

async function loadPlatformStudentsCount(){
    try{
        const statsRef = doc(db,"settings","platformStats");
        const snap = await getDoc(statsRef);
        const count = snap.exists() && Number.isFinite(Number(snap.data().studentsCount))
            ? Number(snap.data().studentsCount)
            : PLATFORM_INITIAL_STUDENTS;
        renderPlatformStudentsCount(count);
    }catch(err){
        console.error("Students counter load error:",err);
        renderPlatformStudentsCount(PLATFORM_INITIAL_STUDENTS);
    }
}

async function incrementStudentsCounterForNewUser(userUid){
    const statsRef = doc(db,"settings","platformStats");
    const userRef = doc(db,"users",userUid);

    await runTransaction(db, async(transaction)=>{
        const [statsSnap,userSnap] = await Promise.all([
            transaction.get(statsRef),
            transaction.get(userRef)
        ]);

        const currentCount = statsSnap.exists() && Number.isFinite(Number(statsSnap.data().studentsCount))
            ? Number(statsSnap.data().studentsCount)
            : PLATFORM_INITIAL_STUDENTS;

        // يمنع زيادة العداد أكثر من مرة لنفس الحساب.
        if(userSnap.exists() && userSnap.data().studentCounterCounted === true){
            return;
        }

        transaction.set(statsRef,{
            studentsCount: Math.max(PLATFORM_INITIAL_STUDENTS,currentCount) + 1,
            updatedAt: serverTimestamp()
        },{merge:true});

        transaction.set(userRef,{
            studentCounterCounted:true
        },{merge:true});

        return Math.max(PLATFORM_INITIAL_STUDENTS,currentCount) + 1;
    }).then(newCount=>{
        if(Number.isFinite(Number(newCount))) renderPlatformStudentsCount(newCount);
    });
}

loadPlatformStudentsCount();
onSnapshot(doc(db,"settings","platformStats"),(snap)=>{
    if(snap.exists() && Number.isFinite(Number(snap.data().studentsCount))){
        renderPlatformStudentsCount(snap.data().studentsCount);
    }
},(err)=>console.error("Students counter listener error:",err));

/* AUTH LOGIC */
loginButton.onclick = (e) => {
    e.preventDefault();
    if(sidebar.classList.contains("active")) toggleSidebar();
    if(auth.currentUser){
        signOut(auth);
    } else {
        loginModal.classList.add("active");
    }
};

toggleAuthMode.onclick = () => {
    isSignUp = !isSignUp;
    if(isSignUp){
        authTitle.textContent = "إنشاء حساب جديد";
        authName.style.display = "block";
        authName.required = true;
        authPhone.style.display = "block";
        authPhone.required = true;
        toggleAuthMode.textContent = "لديك حساب بالفعل؟ تسجيل الدخول";
    } else {
        authTitle.textContent = "تسجيل الدخول";
        authName.style.display = "none";
        authName.required = false;
        authPhone.style.display = "none";
        authPhone.required = false;
        toggleAuthMode.textContent = "ليس لديك حساب؟ إنشاء حساب جديد";
    }
};

loginForm.onsubmit = async (e) => {
    e.preventDefault();
    loginMessage.textContent = "جاري المعالجة...";
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const name = authName.value.trim();
    const phone = authPhone.value.trim();

    try {
        if(isSignUp) {
            const userCred = await createUserWithEmailAndPassword(auth, email, password);
            await updateProfile(userCred.user, { displayName: name });
            await setDoc(doc(db, "users", userCred.user.uid), {
                uid: userCred.user.uid,
                name: name,
                email: email,
                phone: phone,
                subscriptions: [],
                createdAt: serverTimestamp()
            });
            await incrementStudentsCounterForNewUser(userCred.user.uid);
        } else {
            await signInWithEmailAndPassword(auth, email, password);
        }
        loginModal.classList.remove("active");

        // إذا كان الطالب حاول فتح كورس قبل تسجيل الدخول، نرجعه لنفس الكورس تلقائياً.
        if (pendingCourseAfterLogin) {
            const pending = pendingCourseAfterLogin;
            pendingCourseAfterLogin = null;
            setTimeout(async () => {
                if (pending.type === "payment") {
                    openPaymentModal(pending.courseId, pending.title, pending.price);
                } else if (pending.type === "builtin" && pending.link) {
                    window.open(pending.link, "_blank", "noopener,noreferrer");
                } else {
                    openCourseContent(pending.courseId, pending.title, pending.link || "");
                }
            }, 300);
        }
        loginMessage.textContent = "";
        loginForm.reset();
    } catch(err) {
        console.error(err);
        loginMessage.textContent = "خطأ: " + err.message;
    }
};

onAuthStateChanged(auth, async (user) => {
    if(user){
        loginButton.textContent = "تسجيل الخروج (" + (user.displayName || "طالب") + ")";
        try {
            const uDoc = await getDoc(doc(db, "users", user.uid));
            if(uDoc.exists()) {
                currentUserSubscriptions = uDoc.data().subscriptions || [];
            }
            if(await isAdminUser(user)) showAdminShortcut();
        } catch(e) { console.error(e); }
    } else {
        loginButton.textContent = "تسجيل الدخول";
        currentUserSubscriptions = [];
    }
    loadCourses();
    loadProjectsList();
    refreshExamAttemptCounts();
    loadMyCertificates();
});


/* ================= PROJECTS / PAYMENTS / ADMIN LOADERS ================= */

window.openPaymentModal=(courseId,title,price)=>{
    if(!auth.currentUser){
        pendingCourseAfterLogin={courseId,title,type:"payment",price};
        loginModal.classList.add("active");
        return;
    }
    document.getElementById("payCourseId").value=courseId;
    document.getElementById("payCourseTitle").value=title;
    document.getElementById("paymentCoursePrice").textContent=price || "150 ج.م";
    paymentModal.classList.add("active");
};

paymentForm.onsubmit=async(e)=>{
    e.preventDefault();
    if(!auth.currentUser){ loginModal.classList.add("active"); return; }
    const file=document.getElementById("payReceiptImage").files[0];
    const msg=document.getElementById("payCourseTitle");
    if(!file) return;

    const submitBtn=paymentForm.querySelector('button[type="submit"]');
    const oldText=submitBtn.textContent;
    submitBtn.disabled=true;
    submitBtn.textContent="جاري إرسال الإيصال...";
    try{
        // نخزن صورة الإيصال كـ data URL. إذا كانت الصورة كبيرة جداً نرفضها برسالة واضحة
        // بدلاً من ترك الواجهة في حالة تحميل.
        if(file.size > 900000){
            throw new Error("صورة الإيصال كبيرة جداً. اختار صورة أقل من 900KB.");
        }
        const receiptImage=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result);
            reader.onerror=()=>reject(new Error("تعذر قراءة صورة الإيصال."));
            reader.readAsDataURL(file);
        });
        await addDoc(collection(db,"payment_requests"),{
            userId:auth.currentUser.uid,
            userName:auth.currentUser.displayName || "طالب",
            userEmail:auth.currentUser.email || "",
            courseId:document.getElementById("payCourseId").value,
            courseTitle:document.getElementById("payCourseTitle").value,
            receiptImage,
            status:"pending",
            createdAt:serverTimestamp()
        });
        paymentForm.reset();
        paymentModal.classList.remove("active");
        alert("تم إرسال إيصال التحويل بنجاح ✅\nسيتم تفعيل الكورس بعد مراجعة الإدارة.");
    }catch(err){
        alert("تعذر إرسال الإيصال: "+err.message);
    }finally{
        submitBtn.disabled=false;
        submitBtn.textContent=oldText;
    }
};

if(addProjectBtn) addProjectBtn.onclick=()=>{
    if(!auth.currentUser){
        loginModal.classList.add("active");
        loginMessage.textContent="سجّل دخولك أولاً لإرسال مشروعك.";
        return;
    }
    projectModal.classList.add("active");
};

addProjectForm.onsubmit=async(e)=>{
    e.preventDefault();
    if(!auth.currentUser) return;
    const btn=addProjectForm.querySelector('button[type="submit"]');
    const oldText=btn.textContent;
    btn.disabled=true;
    btn.textContent="جاري إرسال المشروع...";
    try{
        await addDoc(collection(db,"projects"),{
            userId:auth.currentUser.uid,
            userName:auth.currentUser.displayName || "طالب",
            userEmail:auth.currentUser.email || "",
            courseName:document.getElementById("projCourseName").value.trim(),
            title:document.getElementById("projTitle").value.trim(),
            description:document.getElementById("projDesc").value.trim(),
            link:document.getElementById("projLink").value.trim(),
            status:"pending",
            grade:"",
            feedback:"",
            createdAt:serverTimestamp()
        });
        addProjectForm.reset();
        projectModal.classList.remove("active");
        alert("تم إرسال مشروعك للمراجعة بنجاح 🚀");
        loadProjectsList();
    }catch(err){
        alert("تعذر إرسال المشروع: "+err.message);
    }finally{
        btn.disabled=false;
        btn.textContent=oldText;
    }
};

async function loadProjectsList(){
    if(!document.getElementById("projectsContainer")) return;
    const container=document.getElementById("projectsContainer");
    if(!container) return;
    container.innerHTML='<div class="card" style="text-align:center;">جاري تحميل المشاريع...</div>';
    try{
        const snap=await getDocs(collection(db,"projects"));
        const docs=snap.docs.filter(d=>{
            const x=d.data();
            return !auth.currentUser || x.userId===auth.currentUser.uid || x.status==="approved";
        });
        container.innerHTML="";
        if(!docs.length){
            container.innerHTML='<div class="card" style="text-align:center;">لا توجد مشاريع معروضة حالياً.</div>';
            return;
        }
        docs.forEach(d=>{
            const x=d.data();
            const card=document.createElement("div");
            card.className="card";
            const status=x.status==="approved" ? "تم الاعتماد ✅" : x.status==="rejected" ? "يحتاج تعديلات ❌" : "قيد المراجعة ⏳";
            card.innerHTML=`
                <div>
                    <span class="badge-price ${x.status==="approved"?"badge-free":"badge-owned"}">${status}</span>
                    <h3>${escapeHTML(x.title||"مشروع بدون عنوان")}</h3>
                    <p style="color:#aab4c4;margin-top:6px;">${escapeHTML(x.courseName||"")}</p>
                    <p style="margin-top:10px;">${escapeHTML(x.description||"")}</p>
                    ${x.grade?`<p style="color:#d9ad55;margin-top:10px;"><b>التقييم:</b> ${escapeHTML(x.grade)}</p>`:""}
                    ${x.feedback?`<p style="color:#aab4c4;margin-top:6px;"><b>ملاحظات:</b> ${escapeHTML(x.feedback)}</p>`:""}
                </div>
                <a class="btn btn-gold" href="${escapeHTML(x.link||"#")}" target="_blank" rel="noopener" style="margin-top:15px;text-align:center;">فتح المشروع 🔗</a>
            `;
            container.appendChild(card);
        });
    }catch(e){
        container.innerHTML=`<div class="card" style="color:#ff8f8f;text-align:center;">تعذر تحميل المشاريع: ${escapeHTML(e.message)}</div>`;
    }
}

async function loadAdminPaymentsList(){
    const tbody=document.getElementById("adminPaymentsTableBody");
    if(!tbody) return;
    tbody.innerHTML='<tr><td colspan="5" style="text-align:center;">جاري تحميل طلبات الدفع...</td></tr>';
    try{
        const snap=await getDocs(collection(db,"payment_requests"));
        tbody.innerHTML="";
        if(snap.empty){
            tbody.innerHTML='<tr><td colspan="5" style="text-align:center;">لا توجد طلبات دفع حالياً.</td></tr>';
            return;
        }
        snap.docs.forEach(d=>{
            const x=d.data();
            const tr=document.createElement("tr");
            const status=x.status==="approved"?"مفعل ✅":x.status==="rejected"?"مرفوض ❌":"معلق ⏳";
            const receipt=x.receiptImage||x.receipt||"";
            tr.innerHTML=`
                <td>${escapeHTML(x.userName||"طالب")}</td>
                <td>${escapeHTML(x.courseTitle||x.courseId||"")}</td>
                <td>${receipt?`<a href="${escapeHTML(receipt)}" target="_blank" class="btn" style="padding:5px 8px;">عرض الإيصال 🧾</a>`:"لا يوجد"}</td>
                <td>${status}</td>
                <td>
                    ${x.status==="pending"
                    ?`<button class="btn btn-success" style="padding:5px 8px;" onclick="approvePayment('${d.id}')">تفعيل</button>
                      <button class="btn btn-danger" style="padding:5px 8px;" onclick="rejectPayment('${d.id}')">رفض</button>`
                    :"—"}
                </td>`;
            tbody.appendChild(tr);
        });
    }catch(e){
        tbody.innerHTML=`<tr><td colspan="5" style="text-align:center;color:#ff8f8f;">تعذر تحميل طلبات الدفع: ${escapeHTML(e.message)}</td></tr>`;
    }
}

window.approvePayment=async(id)=>{
    try{
        const ref=doc(db,"payment_requests",id);
        const snap=await getDoc(ref);
        if(!snap.exists()) return;
        const p=snap.data();
        await updateDoc(ref,{status:"approved",approvedAt:serverTimestamp()});
        if(p.userId && p.courseId){
            const userRef=doc(db,"users",p.userId);
            const u=await getDoc(userRef);
            const subscriptions=u.exists() ? (u.data().subscriptions||[]) : [];
            if(!subscriptions.includes(p.courseId)){
                await setDoc(userRef,{subscriptions:[...subscriptions,p.courseId]}, {merge:true});
            }
        }
        await loadAdminPaymentsList();
        alert("تم تفعيل الكورس للطالب بنجاح ✅");
    }catch(e){alert("تعذر التفعيل: "+e.message);}
};

window.rejectPayment=async(id)=>{
    if(!confirm("هل تريد رفض طلب الدفع؟")) return;
    try{
        await updateDoc(doc(db,"payment_requests",id),{status:"rejected",updatedAt:serverTimestamp()});
        await loadAdminPaymentsList();
    }catch(e){alert("تعذر رفض الطلب: "+e.message);}
};

async function loadAdminProjectsList(){
    const tbody=document.getElementById("adminProjectsTableBody");
    if(!tbody) return;
    tbody.innerHTML='<tr><td colspan="5" style="text-align:center;">جاري تحميل المشاريع...</td></tr>';
    try{
        const snap=await getDocs(collection(db,"projects"));
        tbody.innerHTML="";
        if(snap.empty){
            tbody.innerHTML='<tr><td colspan="5" style="text-align:center;">لا توجد مشاريع حالياً.</td></tr>';
            return;
        }
        snap.docs.forEach(d=>{
            const x=d.data();
            const tr=document.createElement("tr");
            const status=x.status==="approved" ? "معتمد ✅" : x.status==="rejected" ? "مرفوض ❌" : (x.grade||"قيد التقييم ⏳");
            tr.innerHTML=`
                <td>${escapeHTML(x.userName||"طالب")}</td>
                <td>${escapeHTML(x.title||"")}</td>
                <td><a href="${escapeHTML(x.link||"#")}" target="_blank" class="btn" style="padding:5px 8px;">فتح 🔗</a></td>
                <td>${escapeHTML(status)}</td>
                <td>
                    <button class="btn btn-gold" style="padding:5px 8px;" onclick="openProjectEvaluation('${d.id}')">تقييم</button>
                    ${x.status==="approved"?`<button class="btn" style="padding:5px 8px;" onclick="showCertificate('${d.id}')">الشهادة</button>`:""}
                </td>`;
            tbody.appendChild(tr);
        });
    }catch(e){
        tbody.innerHTML=`<tr><td colspan="5" style="text-align:center;color:#ff8f8f;">تعذر تحميل المشاريع: ${escapeHTML(e.message)}</td></tr>`;
    }
}

window.openProjectEvaluation=async(id)=>{
    try{
        const snap=await getDoc(doc(db,"projects",id));
        if(!snap.exists()) return;
        const x=snap.data();
        document.getElementById("evalProjId").value=id;
        document.getElementById("evalGrade").value=x.grade||"ممتاز مرتفع 🌟";
        document.getElementById("evalFeedback").value=x.feedback||"";
        evalModal.classList.add("active");
    }catch(e){alert("تعذر فتح التقييم: "+e.message);}
};

evalForm.onsubmit=async(e)=>{
    e.preventDefault();
    const id=document.getElementById("evalProjId").value;
    try{
        await updateDoc(doc(db,"projects",id),{
            grade:document.getElementById("evalGrade").value,
            feedback:document.getElementById("evalFeedback").value.trim(),
            status:"approved",
            evaluatedAt:serverTimestamp()
        });
        evalModal.classList.remove("active");
        await loadAdminProjectsList();
        await loadProjectsList();
        alert("تم اعتماد التقييم بنجاح وإصدار الشهادة للطالب ✅");
    }catch(err){alert("تعذر اعتماد التقييم: "+err.message);}
};

window.showCertificate=async(id)=>{
    try{
        const snap=await getDoc(doc(db,"projects",id));
        if(!snap.exists()) return;
        const x=snap.data();
        document.getElementById("certStudentName").textContent=x.userName||"اسم الطالب";
        document.getElementById("certCourseTitle").textContent=x.courseName||"اسم المسار";
        document.getElementById("certGrade").textContent=x.grade||"ممتاز";
        document.getElementById("certDate").textContent=new Date().toLocaleDateString("ar-EG");
        document.getElementById("certModal").classList.add("active");
    }catch(e){alert("تعذر عرض الشهادة: "+e.message);}
};

/* ===== CERTIFICATE EXPORT (4K) ===== */
/* 3840 px across an A4 landscape page is 328 dpi, so the sheet is sharp when printed,
   on a phone screen and when a university or employer zooms in on it. The sheet is
   scaled down on screen (zoom 0.66), so the capture lifts the zoom first; otherwise
   the export would come out at a third of the resolution. */
const CERT_EXPORT_WIDTH = 3840;

async function captureCertificateCanvas(){
    const target = certSheet();
    if(!target || typeof html2canvas === "undefined") return null;
    const prevZoom = target.style.zoom;
    const prevTransform = target.style.transform;
    target.style.zoom = "1";
    target.style.transform = "none";
    try{
        return await html2canvas(target, {
            scale: CERT_EXPORT_WIDTH / 1123,
            useCORS: true,
            backgroundColor: "#ffffff",
            width: 1123, height: 794, windowWidth: 1123
        });
    }finally{
        target.style.zoom = prevZoom;
        target.style.transform = prevTransform;
    }
}

/* One download path for both formats, built on a blob URL: the download attribute is
   what makes the file land in the phone's Files/Downloads instead of opening a blank
   tab, and the blob keeps a 4K PNG out of the address bar, which iOS chokes on. */
function saveCertificateFile(blob, filename){
    if(!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function(){
        if(a.parentElement) a.remove();
        URL.revokeObjectURL(url);
    }, 20000);
    if(typeof a.download === "undefined"){ window.open(url, "_blank"); }
}

function certificateFileBase(){
    const el = certSheet() ? certSheet().querySelector(".cert-verify-code") : null;
    const code = String((el && el.textContent) || "CVA").trim();
    return "CodeVerse-Certificate-" + code;
}

async function runCertificateExport(buttonId, busyText, failText, produce){
    const btn = document.getElementById(buttonId);
    if(!btn) return;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyText;
    try{
        const canvas = await captureCertificateCanvas();
        if(!canvas){ alert(failText); return; }
        await produce(canvas);
    }catch(e){
        alert(failText + " " + e.message);
    }finally{
        btn.disabled = false;
        btn.textContent = label;
    }
}

document.getElementById("downloadCertPngBtn").onclick = () => runCertificateExport(
    "downloadCertPngBtn", "جاري تجهيز الصورة...", "تعذر تجهيز الشهادة كصورة.",
    async (canvas) => {
        const blob = await new Promise(res => canvas.toBlob(res, "image/png"));
        saveCertificateFile(blob, certificateFileBase() + ".png");
    }
);

document.getElementById("downloadCertPdfBtn").onclick = () => runCertificateExport(
    "downloadCertPdfBtn", "جاري تجهيز الـ PDF...", "تعذر تجهيز الشهادة كـ PDF.",
    async (canvas) => {
        const Ctor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
        if(!Ctor) throw new Error("تعذر تحميل محرك الـ PDF.");
        const pdf = new Ctor({ orientation: "landscape", unit: "pt", format: [841.89, 595.28], compress: true });
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 841.89, 595.28);
        saveCertificateFile(pdf.output("blob"), certificateFileBase() + ".pdf");
    }
);

/* ================= ADMIN ACCESS (Firebase Auth) =================
   لوحة التحكم بقت محمية بحساب أدمن حقيقي على Firebase Auth (إيميل + باسورد).
   مفيش أي باسورد مكتوب في الكود، ومفيش جلسة مفتوحة من غير حساب أدمن.
   صلاحية الأدمن بتتأكد بطريقتين:
     1) الإيميل موجود في assets/config.js داخل adminEmails، أو
     2) فيه مستند في Firestore في مجموعة admins باسم uid الحساب. */
const ADMIN_EMAILS = (window.CV_CONFIG && Array.isArray(window.CV_CONFIG.adminEmails))
    ? window.CV_CONFIG.adminEmails.map(e => String(e).trim().toLowerCase()).filter(Boolean)
    : [];

let adminVerified = false;
let adminGateStarted = false;

async function isAdminUser(user){
    if(!user) return false;
    const email = String(user.email || "").trim().toLowerCase();
    if(email && ADMIN_EMAILS.indexOf(email) !== -1) return true;
    try{
        const snap = await getDoc(doc(db, "admins", user.uid));
        if(snap.exists() && snap.data() && snap.data().active !== false) return true;
    }catch(err){ /* القواعد بتمنع القراءة لأي حد مش أدمن — يعني الحساب مش أدمن */ }
    return false;
}

function setAdminMessage(text){
    if(adminAuthMessage) adminAuthMessage.textContent = text || "";
}

/* زرار اللوحة مش موجود في الصفحات خالص. بيظهر بس للأدمن اللي داخل بحسابه. */
function showAdminShortcut(){
    if(document.getElementById("adminModalBtn")) return;
    const loginEl = document.getElementById("loginButton");
    const box = loginEl ? loginEl.parentElement : null;
    if(!box) return;
    const link = document.createElement("a");
    link.id = "adminModalBtn";
    link.className = "btn btn-gold";
    link.href = "/admin.html";
    link.style.textAlign = "center";
    link.innerHTML = '\u2699\uFE0F لوحة التحكم <span id="adminPendingBadge" style="display:none; background:red; color:#fff; border-radius:50%; padding:2px 6px; font-size:11px;">!</span>';
    box.appendChild(link);
}

async function openAdminPanelAfterLogin(){
    adminVerified = true;
    if(document.getElementById("adminPanel")){
        unlockAdminPage();
        showAdminShortcut();
        listenToPaymentNotifications();
    }else{
        location.href = "/admin.html";
    }
}

if(adminAuthForm){
    adminAuthForm.onsubmit = async (e) => {
        e.preventDefault();
        const emailEl = document.getElementById("adminEmailInput");
        const passEl = document.getElementById("adminPassInput");
        const email = emailEl ? emailEl.value.trim() : "";
        const password = passEl ? passEl.value : "";
        const submitBtn = adminAuthForm.querySelector('button[type="submit"]');
        if(!email || !password){ setAdminMessage("اكتب إيميل الأدمن والباسورد."); return; }
        if(submitBtn){ submitBtn.disabled = true; submitBtn.textContent = "جاري التحقق..."; }
        setAdminMessage("جاري التحقق من الحساب...");
        try{
            const cred = await signInWithEmailAndPassword(auth, email, password);
            const ok = await isAdminUser(cred.user);
            if(!ok){
                await signOut(auth);
                setAdminMessage("الحساب ده مش حساب أدمن على المنصة.");
                return;
            }
            setAdminMessage("");
            if(passEl) passEl.value = "";
            adminAuthModal.classList.remove("active");
            await openAdminPanelAfterLogin();
        }catch(err){
            const code = String((err && err.code) || "");
            if(code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || code === "auth/invalid-email"){
                setAdminMessage("الإيميل أو الباسورد غلط.");
            }else if(code === "auth/too-many-requests"){
                setAdminMessage("محاولات كتير. استنى شوية وجرب تاني.");
            }else if(code === "auth/network-request-failed"){
                setAdminMessage("مشكلة في الاتصال. راجع النت وجرب تاني.");
            }else{
                setAdminMessage("تعذر الدخول: " + ((err && err.message) || "خطأ غير معروف"));
            }
        }finally{
            if(submitBtn){ submitBtn.disabled = false; submitBtn.textContent = "تحقق ودخول"; }
        }
    };
}

/* لينك سريع للوحة من غير ما يبان في القائمة: /#admin */
if(!document.getElementById("adminPanel") && location.hash === "#admin" && adminAuthModal){
    adminAuthModal.classList.add("active");
}

if(closeAdminPanel) closeAdminPanel.onclick = async () => {
    adminVerified = false;
    try{ await signOut(auth); }catch(err){}
    location.href = "/index.html";
};

/* صفحة اللوحة نفسها: متفتحش غير بحساب أدمن مسجل دخول */
if(document.getElementById("adminPanel")){
    const lockedSection = document.getElementById("adminLocked");
    const panelSection = document.getElementById("adminPanel");
    const setLocked = (locked, hint) => {
        if(panelSection) panelSection.style.display = locked ? "none" : "block";
        if(lockedSection) lockedSection.style.display = locked ? "block" : "none";
        const hintEl = document.getElementById("adminLockedHint");
        if(hintEl && hint) hintEl.textContent = hint;
        if(locked && adminAuthModal && !adminGateStarted){
            adminAuthModal.classList.add("active");
        }
        adminGateStarted = true;
    };
    setLocked(true);
    onAuthStateChanged(auth, async (user) => {
        if(!user){
            adminVerified = false;
            setLocked(true);
            return;
        }
        const ok = await isAdminUser(user);
        if(ok){
            adminVerified = true;
            setLocked(false);
            showAdminShortcut();
            listenToPaymentNotifications();
        }else{
            adminVerified = false;
            setLocked(true, "أنت مسجل دخول بحساب طالب. اقفل الجلسة وسجّل الدخول بحساب الأدمن.");
        }
    });
}

/* لوحة التحكم صفحة مستقلة: تفتح بعد كلمة السر، وتفضل مفتوحة في نفس الجلسة */
function unlockAdminPage(){
    const panel = document.getElementById("adminPanel");
    const locked = document.getElementById("adminLocked");
    if(panel) panel.style.display = "block";
    if(locked) locked.style.display = "none";
    loadAdminPaymentsList();
    loadAdminProjectsList();
    loadAdminCoursesList();
    loadStudentsList();
    loadCertificatesList();
    loadAdminExams();
    fillExamCourseSelect();
    if(announcementData){
        const input = document.getElementById("announcementInput");
        if(input) input.value = announcementData.message || "";
        const st = parseDateValue(announcementData.startAt);
        const en = parseDateValue(announcementData.endAt);
        const stEl = document.getElementById("announcementStart");
        const enEl = document.getElementById("announcementEnd");
        if(st && stEl) stEl.value = new Date(st.getTime()-st.getTimezoneOffset()*60000).toISOString().slice(0,16);
        if(en && enEl) enEl.value = new Date(en.getTime()-en.getTimezoneOffset()*60000).toISOString().slice(0,16);
    }
}
if(document.getElementById("adminPanel")){
    let unlocked = false;
    try{ unlocked = sessionStorage.getItem("cv_admin_ok") === "1"; }catch(err){}
    if(unlocked){ unlockAdminPage(); }
    else { adminAuthModal.classList.add("active"); }
}

document.getElementById("courseContentModal").addEventListener("click",(e)=>{
    if(e.target.id==="courseContentModal") closeCourseContentModal();
});
document.getElementById("loginModal").addEventListener("click",(e)=>{
    if(e.target.id==="loginModal") loginModal.classList.remove("active");
});
document.getElementById("closeStudentProgress").onclick = () => {
    document.getElementById("studentProgressModal").classList.remove("active");
};
document.getElementById("studentProgressModal").addEventListener("click",(e)=>{
    if(e.target.id==="studentProgressModal") e.target.classList.remove("active");
});
document.getElementById("paymentModal").addEventListener("click",(e)=>{
    if(e.target.id==="paymentModal") paymentModal.classList.remove("active");
});
document.getElementById("projectModal").addEventListener("click",(e)=>{
    if(e.target.id==="projectModal") projectModal.classList.remove("active");
});
document.getElementById("evalModal").addEventListener("click",(e)=>{
    if(e.target.id==="evalModal") evalModal.classList.remove("active");
});
document.getElementById("certModal").addEventListener("click",(e)=>{
    if(e.target.id==="certModal") document.getElementById("certModal").classList.remove("active");
});

if(adminSettingsForm) adminSettingsForm.onsubmit = async (e) => {
    e.preventDefault();
    const newVodafone = document.getElementById("adminVodafoneInput").value.trim();
    const newTelegram = document.getElementById("adminTelegramInput").value.trim();
    const newWhatsapp = document.getElementById("adminWhatsappInput").value.trim();

    try {
        await setDoc(doc(db, "settings", "general"), {
            vodafoneNumber: newVodafone,
            telegramLink: newTelegram,
            whatsappLink: newWhatsapp,
            updatedAt: serverTimestamp()
        });
        alert("تم حفظ إعدادات المنصة بنجاح!");
        loadSiteSettings();
    } catch(err) { alert("حدث خطأ: " + err.message); }
};

/* REAL-TIME ADMIN NOTIFICATIONS FOR PAYMENTS */
let initialPaymentLoad = true;
function listenToPaymentNotifications() {
    const q = query(collection(db, "payment_requests"), where("status", "==", "pending"));
    onSnapshot(q, (snapshot) => {
        const badge = document.getElementById("adminPendingBadge");
        if (badge) {
            badge.style.display = snapshot.docs.length > 0 ? "inline-block" : "none";
        }

        if (!initialPaymentLoad) {
            snapshot.docChanges().forEach((change) => {
                if (change.type === "added") {
                    // Play notification chime
                    try {
                        const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3");
                        audio.play().catch(()=>{});
                    } catch(e){}
                    alert("🔔 تنبيه أدمن: وصل دفع جديد بحاجة للمراجعة من الطالب: " + change.doc.data().userName);
                }
            });
        }
        initialPaymentLoad = false;
    }, (error) => {
        console.warn("تعذر متابعة طلبات الدفع", error);
    });
}
/* بيبدأ بعد تسجيل دخول الأدمن بس — مش لكل زائر */

/* COURSES SYSTEM - COURSE -> MULTIPLE LESSONS */
function youtubeEmbedUrl(url){
    if(!url) return "";
    try{
        const u=new URL(url);
        if(u.hostname.includes("youtu.be")) return `https://www.youtube.com/embed/${u.pathname.replace("/","")}`;
        if(u.hostname.includes("youtube.com")){
            const id=u.searchParams.get("v");
            if(id) return `https://www.youtube.com/embed/${id}`;
            const parts=u.pathname.split("/").filter(Boolean);
            if(parts[0]==="shorts" && parts[1]) return `https://www.youtube.com/embed/${parts[1]}`;
            if(parts[0]==="embed" && parts[1]) return `https://www.youtube.com/embed/${parts[1]}`;
        }
    }catch(e){}
    return url;
}

async function getCourseLessons(courseId){
    const snap=await getDocs(collection(db,"courses",courseId,"lessons"));
    return snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>{
        // ترتيب الدروس الرسمي من قائمة التشغيل نفسها، والترتيب الزمني احتياطي فقط.
        const ao=Number(a.order), bo=Number(b.order);
        if(Number.isFinite(ao) && Number.isFinite(bo) && ao!==bo) return ao-bo;
        const aa=a.createdAt?.seconds || 0, bb=b.createdAt?.seconds || 0;
        return aa-bb;
    });
}

async function getCourseLessonCount(courseId){
    try{return (await getDocs(collection(db,"courses",courseId,"lessons"))).size;}catch(e){return 0;}
}

// كورس تبع قسم "كورسات مجانية من الويب"؟ لازم العلامة source:"elzero" وقائمة تشغيل معاها.
// أي كورس تاني (كورسات الأكاديمية اللي بيضيفها من لوحة الإدارة) بيتعامل ككورس أساسي وفوق القسم المجاني دايماً.
function isFreeWebCourse(course){
    if(!course) return false;
    return String(course.source||"")==="elzero" && !!String(course.playlistId||"").trim();
}

async function loadCourses(){
    if(!document.getElementById("coursesContainer")) return;
    const container=document.getElementById("coursesContainer");
    container.innerHTML="";
    const ownCourses=[];
    const elzeroCourses=[];
    try{
        const snapshot=await getDocs(collection(db,"courses"));
        snapshot.forEach(docSnap=>{
            const data=docSnap.data();data.id=docSnap.id;
            // القاعدة الثابتة: أي كورس بتاع الأكاديمية (حتى اللي يتضاف بعدين) بيقعد فوق قسم المجاني.
            // القسم المجاني محصور في الكورسات اللي جاية من قائمة تشغيل Elzero بالعلامتين مع بعض.
            if(isFreeWebCourse(data)) elzeroCourses.push(data); else ownCourses.push(data);
        });
    }catch(err){console.warn("تعذر جلب الكورسات",err);}
    // قاعدة ترتيب ثابتة: كل كورسات الأكاديمية فوق قسم الكورسات المجانية دايماً.
    // جوه بلوك الأكاديمية: الكورس المثبّت بـ order أصغر رقم بيقعد الأول (كورس الأردوينو order=0)،
    // وبعده أي كورس جديد بيتضاف بينزل تحته على طول لأن الأحدث createdAt بيجي قبل الأقدم.
    // فكورس بيضيفه بكرة بيبقى تاني واحد، وعمره ما بينزل تحت كورسات Elzero.
    ownCourses.sort((a,b)=>{
        const ao=Number(a.order), bo=Number(b.order);
        const ah=Number.isFinite(ao)?ao:Number.MAX_SAFE_INTEGER;
        const bh=Number.isFinite(bo)?bo:Number.MAX_SAFE_INTEGER;
        if(ah!==bh) return ah-bh;
        const ac=a.createdAt?.seconds || 0, bc=b.createdAt?.seconds || 0;
        if(ac!==bc) return bc-ac;
        return String(a.title||"").localeCompare(String(b.title||""),"ar");
    });
    elzeroCourses.sort((a,b)=>Number(a.order||0)-Number(b.order||0));
    for(const c of ownCourses) await appendCourseCard(container,c);
    if(elzeroCourses.length || fullStackRoadmap.length){
        const divider=document.createElement("div");
        divider.style.cssText="grid-column:1/-1;margin:26px 0 2px;padding-top:22px;border-top:1px solid #1b2a40;";
        divider.innerHTML='<h3 style="color:#d9ad55;font-size:20px;margin:0;">كورسات مجانية من الويب</h3>'
            + '<p style="color:#aab4c4;font-size:14px;margin:6px 0 0;">دروس كاملة بالترتيب من قناة Elzero Web School، وبتتفتح جوه المنصة. الكورسات اللي لسه ملهاش قائمة تشغيل رسمية بتفتح على يوتيوب.</p>';
        container.appendChild(divider);
        for(const c of elzeroCourses) await appendCourseCard(container,c);
        for(const c of fullStackRoadmap) await appendCourseCard(container,c);
    }
}

async function appendCourseCard(container,course){
    const card=document.createElement("div");
    card.className="card";

    const isPaid=course.type==="paid";
    const courseId=course.id || course.title;
    const isSubscribed=currentUserSubscriptions.includes(courseId);
    const isBuiltIn=!String(courseId).startsWith("-") && !course.createdAt ? true : false;
    const lessonCount=isBuiltIn ? 0 : await getCourseLessonCount(courseId);

    let badgeClass="badge-free";
    let badgeText=course.source==="elzero" ? "مجاني - Elzero Web School" : "مجاني (CodeVerse)";

    if(isPaid){
        if(isSubscribed){
            badgeClass="badge-owned";
            badgeText="مفعل ومفتوح";
        }else{
            badgeClass="badge-paid";
            badgeText=`مدفوع (${course.price || "150"} ج.م)`;
        }
    }

    let actionButton="";
    const builtInLink = isBuiltIn ? String(course.link || "").trim() : "";

    if(!auth.currentUser){
        actionButton=`<button class="btn btn-gold course-card-action"
            onclick="requireLoginForCourse('${escapeHTML(courseId)}','${escapeHTML(course.title)}','${isPaid?'paid':'free'}','${escapeHTML(course.price || '150 ج.م')}','${escapeHTML(builtInLink)}')">
            تسجيل الدخول لفتح الكورس
        </button>`;
    }else if(isBuiltIn && builtInLink){
        // الكورس المدمج يرجع للرابط الأصلي بدل محاولة البحث عن دروسه داخل Firestore.
        actionButton=`<button class="btn btn-gold course-card-action"
            onclick="openCourseContent('${escapeHTML(courseId)}','${escapeHTML(course.title)}','${escapeHTML(builtInLink)}')">
            📚 دخول إلى الكورس
        </button>`;
    }else if(!isPaid || isSubscribed){
        actionButton=`<button class="btn btn-gold course-card-action"
            onclick="openCourseContent('${escapeHTML(courseId)}','${escapeHTML(course.title)}')">
            📚 دخول إلى الكورس
        </button>`;
    }else{
        actionButton=`<button class="btn btn-gold course-card-action"
            onclick="openPaymentModal('${escapeHTML(courseId)}','${escapeHTML(course.title)}','${escapeHTML(course.price || '150 ج.م')}')">
            💳 شراء الكورس واشتراك
        </button>`;
    }

    const logoUrl=String(course.logoUrl||course.logo||"").trim();

    const courseTitle=course.title || course.language || course.lang || "الكورس";

    // صور اللغات للكورسات المدمجة داخل المنصة فقط.
    // الكورسات التي يضيفها الأدمن تحتفظ بأيقونة عامة إذا لم يكن لها لوجو.
    const languageLogos={
        "HTML":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/html5/html5-original.svg",
        "CSS":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/css3/css3-original.svg",
        "JS":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/javascript/javascript-original.svg",
        "JavaScript":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/javascript/javascript-original.svg",
        "React":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/react/react-original.svg",
        "Next.js":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/nextjs/nextjs-original.svg",
        "TS":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/typescript/typescript-original.svg",
        "TypeScript":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/typescript/typescript-original.svg",
        "Sass":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/sass/sass-original.svg",
        "Tailwind":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/tailwindcss/tailwindcss-original.svg",
        "Node.js":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/nodejs/nodejs-original.svg",
        "PHP":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/php/php-original.svg",
        "Laravel":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/laravel/laravel-original.svg",
        "Python":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/python/python-original.svg",
        "Django":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/django/django-plain.svg",
        "SQL":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/mysql/mysql-original.svg",
        "C++":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/cplusplus/cplusplus-original.svg",
        "OOP":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/csharp/csharp-original.svg",
        "Git":"https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/git/git-original.svg"
    };

    const languageKey=String(course.lang || course.language || "").trim();
    // غلاف بديل واضح لأي كورس من غير صورة: اسم اللغة، أو أول كلمتين من اسم الكورس.
    const coverLabel = languageKey || String(courseTitle).trim().split(/\s+/).slice(0,2).join(" ") || "كورس";
    const languageLogo=languageLogos[languageKey] || "";
    const isElzeroCourse=course.source==="elzero";
    const isBuiltInCourse=fullStackRoadmap.some(item=>item.id===courseId);
    // الكورسات المدمجة لا يظهر بجوار عنوانها أيقونة لابتوب؛ اللوجو نفسه داخل الغلاف الكبير يكفي.
    const courseIconHtml = (isBuiltInCourse || isElzeroCourse)
        ? ""
        : `<span class="course-card-heading-emoji">💻</span>`;

    /*
     * Large cover:
     * - Admin-created course -> uploaded course image.
     * - Built-in course -> language logo inside the same large rectangle.
     * - Otherwise -> normal placeholder.
     */
    const logoHtml = logoUrl
        ? `<div class="course-logo-wrap">
                <img
                    src="${escapeHTML(logoUrl)}"
                    alt="${escapeHTML(courseTitle)}"
                    loading="lazy"
                    decoding="async"
                    onerror="this.onerror=null;var d=document.createElement('div');d.className='course-logo-fallback';d.textContent='\ud83d\uddbc';this.parentElement.replaceChildren(d)"
                >
           </div>`
        : (languageLogo
            ? `<div class="course-logo-wrap built-in-language-cover">
                    <img
                        src="${languageLogo}"
                        alt="${escapeHTML(languageKey)}"
                        loading="lazy"
                        decoding="async"
                        onerror="this.onerror=null;this.remove();"
                    >
               </div>`
            : `<div class="course-logo-wrap">
                    <div class="course-logo-fallback">${escapeHTML(coverLabel)}</div>
               </div>`);

    card.innerHTML=`
        <div>
            <span class="badge-price ${badgeClass}">${badgeText}</span>

            ${logoHtml}

            <div class="course-card-heading">
                ${courseIconHtml ? `<span class="course-card-heading-icon">${courseIconHtml}</span>` : ""}
                <h3 class="course-card-title">${escapeHTML(courseTitle)}</h3>
            </div>

            <p class="course-card-description">
                ${escapeHTML(course.description || course.desc || "كورس تعليمي متكامل لتعلم المهارات المطلوبة خطوة بخطوة.")}
            </p>

            ${isBuiltIn && /^https:\/\/www\.youtube\.com\//i.test(builtInLink)
                ? `<a class="course-youtube-playlist" href="${escapeHTML(builtInLink)}" target="_blank" rel="noopener noreferrer">قائمة تشغيل الكورس على YouTube</a>`
                : ""
            }

            ${!isBuiltIn
                ? `<p class="course-card-lessons">${lessonCount} درس داخل الكورس</p>`
                : ""
            }
        </div>

        ${actionButton}
    `;

    container.appendChild(card);
}
window.requireLoginForCourse=(courseId,title,type,price,link)=>{
    pendingCourseAfterLogin={
        courseId,
        title,
        type:type==="paid"?"payment":"course",
        price,
        link:link || ""
    };
    loginModal.classList.add("active");
    loginMessage.textContent="سجّل دخولك أولاً، وبعدها هنفتح لك نفس الكورس تلقائياً 🔐";
};

window.closeCourseContentModal=()=>{
    const modal=document.getElementById("courseContentModal");
    if(modal) modal.classList.remove("active");
    const list=document.getElementById("courseLessonsList");
    if(list) list.innerHTML="";
    document.body.style.overflow="";
};

window.openCourseContent=async(courseId,title,link)=>{
    // الكورسات المدمجة القديمة مصدرها الخارجي (Elzero / الروابط الأصلية)
    // ولا تعتمد على مجموعة courses في Firestore ولا على دروس subcollection.
    const builtInCourse = fullStackRoadmap.find(c => c.id === courseId);
    const externalLink = link || builtInCourse?.link || "";
    if(builtInCourse && externalLink){
        if(!auth.currentUser){
            pendingCourseAfterLogin={courseId,title,type:"builtin",link:externalLink};
            loginModal.classList.add("active");
            loginMessage.textContent="سجّل دخولك أولاً، وبعدها هنفتح لك الكورس الأصلي تلقائياً 🔐";
            return;
        }
        window.open(externalLink, "_blank", "noopener,noreferrer");
        return;
    }

    if(!auth.currentUser){
        pendingCourseAfterLogin={courseId,title,type:"course"};
        loginModal.classList.add("active");
        return;
    }

    const modal=document.getElementById("courseContentModal");
    const list=document.getElementById("courseLessonsList");
    const titleEl=document.getElementById("courseViewerTitle");
    const subtitle=document.getElementById("courseViewerSubtitle");

    titleEl.textContent=title;
    subtitle.textContent="افتح الدروس بالترتيب — كل درس يفتح الدرس الذي يليه";
    list.innerHTML='<div style="text-align:center;color:#aab4c4;padding:20px;">جاري تحميل الدروس...</div>';
    modal.classList.add("active");

    try{
        const lessons=await getCourseLessons(courseId);
        if(!lessons.length){
            list.innerHTML='<div style="text-align:center;color:#aab4c4;padding:25px;">لم تتم إضافة دروس لهذا الكورس بعد.</div>';
            return;
        }

        // حفظ تقدم الطالب محليًا: فتح الدرس يفتح الذي يليه.
        const progressKey=`codeverse_progress_${courseId}_${auth.currentUser.uid}`;
        let openedCount=parseInt(localStorage.getItem(progressKey) || "0",10);
        if(!Number.isFinite(openedCount) || openedCount<0) openedCount=0;
        openedCount=Math.min(openedCount,lessons.length);

        // Another device may be ahead of this one: take whichever is further along,
        // and write the cache back so the two agree.
        const remoteProgress = await loadCourseProgress(auth.currentUser.uid, courseId);
        if(remoteProgress && Number(remoteProgress.openedCount) > openedCount){
            openedCount = Math.min(Number(remoteProgress.openedCount) || 0, lessons.length);
            localStorage.setItem(progressKey, String(openedCount));
        }

        const renderLessonList=()=>{
            list.innerHTML="";
            lessons.forEach((lesson,index)=>{
                const unlocked=index<=openedCount;
                const btn=document.createElement("button");
                btn.type="button";
                btn.className=`course-lesson-btn ${unlocked ? "" : "locked"}`;
                btn.innerHTML=`
                    <span style="display:flex;align-items:center;gap:10px;min-width:0;">
                        <span class="lesson-number">${index+1}</span>
                        <span style="text-align:right;">
                            <b style="display:block;color:#fff;">${escapeHTML(lesson.title || `الدرس ${index+1}`)}</b>
                            ${lesson.description?`<small style="display:block;color:#8d9aad;margin-top:4px;">${escapeHTML(lesson.description)}</small>`:""}
                        </span>
                    </span>
                    <span style="font-size:18px;flex:none;">${unlocked ? "▶️" : "🔒"}</span>
                `;

                if(unlocked){
                    btn.onclick=()=>openLessonPlayer(courseId,title,lessons,index,progressKey,()=>{
                        openedCount=Math.min(lessons.length,Math.max(openedCount,index+1));
                        localStorage.setItem(progressKey,String(openedCount));
                        renderLessonList();
                    });
                }else{
                    btn.onclick=()=>alert(`افتح الدرس ${index} أولاً 🔒`);
                }
                list.appendChild(btn);
            });
        };

        renderLessonList();
    }catch(e){
        list.innerHTML=`<div style="color:#ff8f8f;padding:15px;">تعذر تحميل الدروس: ${escapeHTML(e.message)}</div>`;
    }
};

function openLessonPlayer(courseId,title,lessons,index,progressKey,onProgress){
    const lesson=lessons[index];
    const embed=youtubeEmbedUrl(lesson.youtubeUrl || lesson.youtube || "");
    if(!embed){
        alert("رابط فيديو YouTube غير صالح.");
        return;
    }

    // بمجرد فتح الدرس يعتبر الطالب أنه فتحه، وبالتالي يفتح الدرس التالي.
    const newProgress=Math.min(lessons.length,index+1);
    localStorage.setItem(progressKey,String(newProgress));
    saveCourseProgress({ courseId: courseId, courseTitle: title, openedCount: newProgress, totalLessons: lessons.length });
    if(onProgress) onProgress();

    const player=document.createElement("div");
    player.className="course-player-screen";
    player.innerHTML=`
        <div class="course-player-top">
            <button type="button" class="btn" id="lessonBackBtn">← قائمة الدروس</button>
            <div style="flex:1;min-width:0;text-align:right;">
                <div style="color:#d9ad55;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(title)}</div>
                <div style="color:#aab4c4;font-size:12px;margin-top:3px;">الدرس ${index+1} من ${lessons.length} — ${escapeHTML(lesson.title || "")}</div>
            </div>
        </div>
        <div class="course-player-frame">
            <div id="cvYtHost"></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding-top:10px;">
            <button type="button" class="btn" id="prevLessonBtn" ${index===0?"disabled":""}>السابق</button>
            <span style="font-size:12px;color:#8d9aad;">مشاهدة بالوقت الحقيقي — تقدر تسرّع لحد 4x</span>
            <button type="button" class="btn btn-gold" id="nextLessonBtn" ${index>=lessons.length-1?"disabled":""}>الدرس التالي →</button>
        </div>
    `;

    document.body.appendChild(player);
    document.body.style.overflow="hidden";

    /* YouTube IFrame API: المشاهدة بالوقت الحقيقي بس.
       سرعة التشغيل لحد 4x مسموحة، لكن أي قفز لوقت لسه ما اتشافش بيرجع لآخر نقطة. */
    const host = player.querySelector("#cvYtHost");
    const videoIdMatch = String(embed).match(/embed\/([A-Za-z0-9_-]{11})/);
    const videoId = videoIdMatch ? videoIdMatch[1] : "";
    const maxKey = "cvmax:" + progressKey + ":" + index;
    let ytPlayer = null, guardTimer = null, maxWatched = 0;
    try { maxWatched = Number(localStorage.getItem(maxKey) || 0) || 0; } catch(e) { maxWatched = 0; }

    function loadYouTubeApi(){
        return new Promise((resolve) => {
            if(window.YT && window.YT.Player) return resolve();
            const prev = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = function(){
                if(typeof prev === "function"){ try{ prev(); }catch(e){} }
                resolve();
            };
            if(!document.getElementById("ytIframeApi")){
                const tag = document.createElement("script");
                tag.id = "ytIframeApi";
                tag.src = "https://www.youtube.com/iframe_api";
                document.head.appendChild(tag);
            }
        });
    }

    function startGuard(){
        if(guardTimer) clearInterval(guardTimer);
        guardTimer = setInterval(() => {
            if(!ytPlayer || typeof ytPlayer.getCurrentTime !== "function") return;
            let t = 0;
            try { t = ytPlayer.getCurrentTime() || 0; } catch(e) { return; }
            if(t > maxWatched + 2){            // قفز لقدام: نرجّعه لآخر نقطة اتفرج عليها
                try { ytPlayer.seekTo(maxWatched, true); } catch(e) {}
                t = maxWatched;
            }else{
                maxWatched = Math.max(maxWatched, t);
            }
            try { localStorage.setItem(maxKey, String(Math.floor(maxWatched))); } catch(e) {}
        }, 250);
    }

    function stopGuard(){
        if(guardTimer){ clearInterval(guardTimer); guardTimer = null; }
    }

    if(host && videoId){
        loadYouTubeApi().then(() => {
            if(!document.body.contains(host)) return;
            ytPlayer = new window.YT.Player(host, {
                videoId: videoId,
                playerVars: { rel: 0, modestbranding: 1, fs: 1, playsinline: 1, origin: location.origin },
                events: {
                    onReady: () => { try { ytPlayer.setPlaybackRate(1); } catch(e){} startGuard(); },
                    onStateChange: (ev) => {
                        if(ev.data === window.YT.PlayerState.PLAYING) startGuard();
                    }
                }
            });
        });
    }

    // لا ندخل iframe في Fullscreen تلقائياً؛ على الموبايل هذا يخفي زر
    // "قائمة الدروس" الموجود خارج الفيديو ويجعل الرجوع صعباً.

    const back=()=>{
        stopGuard();
        try{
            if(document.fullscreenElement && document.exitFullscreen){
                document.exitFullscreen().catch(()=>{});
            }
        }catch(e){}
        try{ if(ytPlayer && ytPlayer.destroy) ytPlayer.destroy(); }catch(e){}
        ytPlayer = null;
        player.remove();
        document.body.style.overflow="";
    };

    player.querySelector("#lessonBackBtn").onclick=back;
    player.addEventListener("keydown",(e)=>{
        if(e.key==="Escape") back();
    });
    const onFullscreenChange=()=>{
        if(!document.fullscreenElement && !document.body.contains(player)) {
            document.body.style.overflow="";
        }
    };
    document.addEventListener("fullscreenchange",onFullscreenChange,{once:true});

    player.querySelector("#prevLessonBtn").onclick=()=>{
        if(index>0){
            back();
            setTimeout(()=>openLessonPlayer(courseId,title,lessons,index-1,progressKey,onProgress),50);
        }
    };

    player.querySelector("#nextLessonBtn").onclick=()=>{
        if(index<lessons.length-1){
            back();
            setTimeout(()=>openLessonPlayer(courseId,title,lessons,index+1,progressKey,onProgress),50);
        }
    };
}


/* ADD AND MANAGE COURSES VIA ADMIN */
if(addCourseForm) addCourseForm.onsubmit=async(e)=>{
    e.preventDefault();

    const submitBtn=addCourseForm.querySelector('button[type="submit"]');
    const oldBtnText=submitBtn ? submitBtn.textContent : "";

    try{
        const title=document.getElementById("courseTitle").value.trim();
        const language=document.getElementById("courseLang").value.trim();
        const description=document.getElementById("courseDesc").value.trim();
        const type=courseTypeSelect.value;
        const price=coursePriceInput.value || "0";
        const logoFile=courseLogoInput.files && courseLogoInput.files[0];

        if(!title){
            throw new Error("اكتب اسم الكورس أولاً.");
        }

        // لو فيه صورة، نجهزها قبل إنشاء Document في Firestore.
        // بذلك لن يتكون كورس ناقص إذا فشلت معالجة الصورة.
        let logoDataUrl="";
        if(logoFile){
            if(!logoFile.type || !logoFile.type.startsWith("image/")){
                throw new Error("ملف لوجو الكورس يجب أن يكون صورة.");
            }

            if(courseLogoProcessingPromise){
                if(submitBtn){
                    submitBtn.disabled=true;
                    submitBtn.textContent="جاري تجهيز صورة الكورس...";
                }
                logoDataUrl=await courseLogoProcessingPromise;
            }else{
                // في حالة نادرة لم تبدأ فيها المعالجة، نبدأها الآن مرة واحدة.
                logoDataUrl=await compressCourseLogo(logoFile);
            }
        }

        if(submitBtn){
            submitBtn.disabled=true;
            submitBtn.textContent="جاري إنشاء الكورس...";
        }

        const coursePayload={
            title,
            language,
            description,
            type,
            price,
            logoUrl:logoDataUrl,
            createdAt:serverTimestamp()
        };

        // إنشاء الكورس مرة واحدة بالصورة داخله — بدون Firebase Storage.
        const ref=await addDoc(collection(db,"courses"),coursePayload);

        const createdCourseTitle=title;

        alert("تم إنشاء الكورس ولوجوه بنجاح! الآن أضف الفيديوهات من زر إدارة المحتوى 🎬");

        addCourseForm.reset();
        selectedCourseLogoDataUrl="";
        courseLogoProcessingPromise=null;

        if(courseLogoObjectUrl){
            try{ URL.revokeObjectURL(courseLogoObjectUrl); }catch(e){}
            courseLogoObjectUrl="";
        }

        courseLogoPreview.removeAttribute("src");
        courseLogoPreview.classList.remove("active");
        coursePriceInput.style.display="none";
        coursePriceInput.required=false;

        await loadAdminCoursesList();
        await loadCourses();
        openCourseContentManager(ref.id,createdCourseTitle || "الكورس الجديد");

    }catch(err){
        console.error("Course creation error:",err);
        alert("خطأ أثناء إنشاء الكورس: " + (err.message || err));
    }finally{
        if(submitBtn){
            submitBtn.disabled=false;
            submitBtn.textContent=oldBtnText || "إنشاء الكورس";
        }
    }
};

async function loadAdminCoursesList(){
    const tbody=document.getElementById("adminCoursesTableBody");
    try{
        const snapshot=await getDocs(collection(db,"courses"));tbody.innerHTML="";
        if(snapshot.empty){tbody.innerHTML='<tr><td colspan="5" style="text-align:center;">لا توجد كورسات مضافة حالياً.</td></tr>';return;}
        for(const docSnap of snapshot.docs){
            const c=docSnap.data(), count=await getCourseLessonCount(docSnap.id);
            const tr=document.createElement("tr");
            const logoCell=c.logoUrl
                ? `<img src="${escapeHTML(c.logoUrl)}" alt="logo" style="width:44px;height:44px;object-fit:contain;border-radius:8px;background:#080f1d;border:1px solid #2c3b54;padding:3px;">`
                : `<span style="color:#64748b;">بدون</span>`;
            tr.innerHTML=`<td style="text-align:center;">${logoCell}</td><td>${escapeHTML(c.title)}</td><td>${escapeHTML(c.language||"")}</td><td>${c.type==='paid'?`${escapeHTML(c.price)} ج.م`:'مجاني'}</td><td>${count} فيديو <button class="btn btn-gold" onclick="openCourseContentManager('${docSnap.id}','${escapeHTML(c.title)}')" style="padding:4px 7px;font-size:11px;margin-right:5px;">إدارة المحتوى 🎬</button> <button class="btn btn-danger" onclick="deleteCourse('${docSnap.id}')" style="padding:4px 7px;font-size:11px;">حذف 🗑️</button></td>`;
            tbody.appendChild(tr);
        }
    }catch(e){console.error(e);}
}

window.openCourseContentManager=async(courseId,title)=>{
    document.getElementById("courseContentManager").style.display="block";
    document.getElementById("managerCourseId").value=courseId;
    document.getElementById("managerCourseTitle").textContent=title;
    document.getElementById("lessonAdminMessage").textContent="";
    document.getElementById("courseContentManager").scrollIntoView({behavior:"smooth",block:"center"});
    await loadAdminLessons(courseId);
};
window.closeCourseContentManager=()=>{document.getElementById("courseContentManager").style.display="none";document.getElementById("managerCourseId").value="";};

async function loadAdminLessons(courseId){
    const box=document.getElementById("adminLessonsList");box.innerHTML="جاري تحميل الدروس...";
    try{
        const lessons=await getCourseLessons(courseId);
        if(!lessons.length){box.innerHTML='<div style="color:#aab4c4;padding:12px;">لسه مفيش فيديوهات. أضف أول درس من النموذج فوق.</div>';return;}
        box.innerHTML="";
        lessons.forEach((lesson,index)=>{
            const item=document.createElement("div");item.className="lesson-admin-item";
            item.innerHTML=`<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;"><div><b style="color:#fff;">${index+1}. ${escapeHTML(lesson.title||'بدون عنوان')}</b><div style="font-size:12px;color:#aab4c4;margin-top:5px;word-break:break-all;">${escapeHTML(lesson.youtubeUrl||'')}</div></div><button class="btn btn-danger" onclick="deleteLesson('${courseId}','${lesson.id}')" style="padding:4px 8px;font-size:11px;">حذف</button></div>`;
            box.appendChild(item);
        });
    }catch(e){box.innerHTML=`<div style="color:#ff8f8f;">خطأ: ${escapeHTML(e.message)}</div>`;}
}

const addLessonFormEl=document.getElementById("addLessonForm");
if(addLessonFormEl) addLessonFormEl.onsubmit=async(e)=>{
    e.preventDefault();
    const courseId=document.getElementById("managerCourseId").value;
    const msg=document.getElementById("lessonAdminMessage");
    if(!courseId)return;
    try{
        await addDoc(collection(db,"courses",courseId,"lessons"),{
            title:document.getElementById("lessonTitle").value.trim(),
            description:document.getElementById("lessonDescription").value.trim(),
            youtubeUrl:document.getElementById("lessonYoutube").value.trim(),
            createdAt:serverTimestamp()
        });
        msg.textContent="تمت إضافة الفيديو داخل الكورس بنجاح ✅";
        document.getElementById("addLessonForm").reset();
        await loadAdminLessons(courseId);await loadAdminCoursesList();await loadCourses();
    }catch(e){msg.textContent="خطأ: "+e.message;}
};

window.deleteLesson=async(courseId,lessonId)=>{
    if(!confirm("حذف هذا الفيديو من الكورس؟"))return;
    try{await deleteDoc(doc(db,"courses",courseId,"lessons",lessonId));await loadAdminLessons(courseId);await loadAdminCoursesList();await loadCourses();}
    catch(e){alert("خطأ: "+e.message);}
};

window.deleteCourse=async(courseId)=>{
    if(!confirm("هل أنت متأكد من حذف هذا الكورس؟ سيتم حذف الكورس نفسه، ويجب حذف دروسه قبل الحذف النهائي إذا كانت قواعد Firestore لديك تمنع بقاء subcollections."))return;
    try{await deleteDoc(doc(db,"courses",courseId));closeCourseContentManager();alert("تم حذف الكورس.");await loadAdminCoursesList();await loadCourses();}
    catch(e){alert("خطأ: "+e.message);}
};

/* LOAD STUDENTS LIST */
let studentsCache = [];
/* Progress per student, rolled up from the progress documents: how many courses
   they have started, how many lessons they opened, and the overall percentage. */
async function loadProgressIndex(){
    const index = {};
    try{
        const snap = await getDocs(collection(db, PROGRESS_COLLECTION));
        snap.forEach(d => {
            const p = d.data();
            const key = p.uid || "";
            if(!key) return;
            if(!index[key]) index[key] = { courses: 0, opened: 0, total: 0 };
            index[key].courses += 1;
            index[key].opened += Number(p.openedCount) || 0;
            index[key].total += Number(p.totalLessons) || 0;
        });
    }catch(err){ console.warn("progress index failed:", err.message); }
    Object.keys(index).forEach(k => {
        const r = index[k];
        r.percent = r.total ? Math.round((r.opened / r.total) * 100) : 0;
    });
    return index;
}

async function loadStudentsList() {
    const tbody = document.getElementById("studentsTableBody");
    try {
        const snapshot = await getDocs(collection(db, "users"));
        const progressIndex = await loadProgressIndex();
        tbody.innerHTML = "";
        studentsCache = [];
        snapshot.forEach(docSnap => {
            const u = docSnap.data();
            const uid = docSnap.id;
            studentsCache.push({ uid: uid, name: u.name || "طالب", email: u.email || "" });
            const pr = progressIndex[uid];
            const progressCell = pr
                ? `<div style="min-width:120px;">
                       <div style="color:#d9ad55;font-size:12px;">${pr.percent}% · ${pr.opened} من ${pr.total} درس</div>
                       <div style="height:6px;background:#0d1728;border-radius:4px;margin-top:4px;overflow:hidden;">
                           <div style="height:100%;width:${Math.max(0, Math.min(100, pr.percent))}%;background:#d9ad55;"></div>
                       </div>
                       <div style="color:#8d9aad;font-size:11px;margin-top:3px;">${pr.courses} كورس</div>
                   </div>`
                : `<span style="color:#8d9aad;font-size:12px;">لا يوجد بعد</span>`;
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td>${escapeHTML(u.name || "طالب")}</td>
                <td>${escapeHTML(u.email)}</td>
                <td>${escapeHTML(u.phone || "بدون رقم")}</td>
                <td>${progressCell}</td>
                <td><button class="btn" type="button" style="padding:6px 10px;font-size:12px;">عرض</button></td>
            `;
            const btn = tr.querySelector("button");
            btn.onclick = () => openStudentProgress(uid, u.name || "طالب");
            tbody.appendChild(tr);
        });
        if(snapshot.empty){
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;">لا يوجد طلاب مسجلين.</td></tr>`;
        }
        fillManualCertStudents();
    } catch(e){ console.error(e); }
}

async function openStudentProgress(uid, name){
    const modal = document.getElementById("studentProgressModal");
    const box = document.getElementById("studentProgressBody");
    if(!modal || !box) return;
    document.getElementById("studentProgressTitle").textContent = "تقدم " + name;
    box.innerHTML = '<div style="color:#aab4c4;">جاري التحميل...</div>';
    modal.classList.add("active");
    try{
        const snap = await getDocs(query(collection(db, PROGRESS_COLLECTION), where("uid", "==", uid)));
        const rows = snap.docs.map(d => d.data())
            .sort((a, b) => String(a.courseTitle || "").localeCompare(String(b.courseTitle || ""), "ar"));
        if(!rows.length){
            box.innerHTML = '<div style="color:#aab4c4;">لا يوجد تقدم مسجل لهذا الطالب بعد.</div>';
            return;
        }
        box.innerHTML = rows.map(p => {
            const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
            return `<div class="card" style="margin-bottom:10px;">
                <div style="display:flex;justify-content:space-between;gap:10px;color:#fff;font-size:14px;">
                    <b>${escapeHTML(p.courseTitle || p.courseId || "")}</b>
                    <span style="color:#d9ad55;">${p.openedCount || 0} / ${p.totalLessons || 0} · ${pct}%</span>
                </div>
                <div style="height:8px;background:#0d1728;border-radius:6px;margin-top:8px;overflow:hidden;">
                    <div style="height:100%;width:${pct}%;background:#d9ad55;"></div>
                </div>
                <div style="color:#8d9aad;font-size:11px;margin-top:6px;">آخر تحديث: ${escapeHTML(certDateText(p.updatedAt))}</div>
            </div>`;
        }).join("");
    }catch(err){
        box.innerHTML = `<div style="color:#ff8f8f;">تعذر التحميل: ${escapeHTML(err.message)}</div>`;
    }
}

function fillManualCertStudents(){
    const sel = document.getElementById("manualCertStudent");
    if(!sel) return;
    if(!studentsCache.length){ sel.innerHTML = '<option value="">لا يوجد طلاب مسجلين</option>'; return; }
    sel.innerHTML = '<option value="">اختر الطالب...</option>' + studentsCache.slice()
        .sort((a,b)=> String(a.name).localeCompare(String(b.name), "ar"))
        .map(u => `<option value="${escapeHTML(u.uid)}" data-name="${escapeHTML(u.name)}" data-email="${escapeHTML(u.email)}">${escapeHTML(u.name)} | ${escapeHTML(u.email)}</option>`)
        .join("");
}


/* ================= CERTIFICATES ================= */
const CERT_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function makeCertCode(){
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    let raw = "";
    for(let i=0;i<12;i++){ raw += CERT_ALPHABET[bytes[i] % 32]; }
    return raw.slice(0,4) + "-" + raw.slice(4,8) + "-" + raw.slice(8,12);
}

/* Two identifiers are printed on a sheet: the verification code (12 characters) and the
   certificate number (CVA-<track>-<year>-<six characters>). A person types whichever is
   nearest, so both shapes are accepted, with or without dashes. */
function certShape(raw){
    if(/^CVA[A-Z]{2}[0-9]{4}[0-9A-Z]{6}$/.test(raw)) return "number";
    if(raw.length === 12) return "code";
    if(raw.startsWith("CVA") && raw.length === 15) return "code";
    return "other";
}

function normalizeCertCode(value){
    const raw = String(value||"").toUpperCase().replace(/[^0-9A-Z]/g,"");
    if(!raw) return "";
    const shape = certShape(raw);
    if(shape === "number") return "CVA-" + raw.slice(3,5) + "-" + raw.slice(5,9) + "-" + raw.slice(9);
    if(shape === "code"){
        const body = raw.startsWith("CVA") && raw.length === 15 ? raw.slice(3) : raw;
        const grouped = (body.match(/.{1,4}/g) || []).join("-");
        return raw.startsWith("CVA") && raw.length === 15 ? "CVA-" + grouped : grouped;
    }
    return raw;
}

function certKeyCandidates(value){
    const raw = String(value||"").toUpperCase().replace(/[^0-9A-Z]/g,"");
    if(!raw) return [];
    const shape = certShape(raw);
    const keys = [];
    if(shape === "number"){
        keys.push("CVA-" + raw.slice(3,5) + "-" + raw.slice(5,9) + "-" + raw.slice(9));
    } else if(shape === "code"){
        const prefixed = raw.startsWith("CVA") && raw.length === 15;
        const body = prefixed ? raw.slice(3) : raw;
        const grouped = (body.match(/.{1,4}/g) || []).join("-");
        if(prefixed) keys.push("CVA-" + grouped);
        keys.push(grouped);
    } else {
        keys.push(normalizeCertCode(raw));
    }
    return Array.from(new Set(keys.filter(Boolean)));
}

/* One lookup for the public page: document id first (new certificates are keyed by their
   code), then the code field, then the certificate number field. */
async function findCertificate(value){
    const keys = certKeyCandidates(value);
    for(const k of keys){
        const snap = await getDoc(doc(db, "certificates", k));
        if(snap.exists()) return { id: k, data: snap.data() };
    }
    for(const k of keys){
        const byCode = await getDocs(query(collection(db, "certificates"), where("code", "==", k)));
        if(!byCode.empty) return { id: byCode.docs[0].id, data: byCode.docs[0].data() };
        const byNumber = await getDocs(query(collection(db, "certificates"), where("certNumber", "==", k)));
        if(!byNumber.empty) return { id: byNumber.docs[0].id, data: byNumber.docs[0].data() };
    }
    return null;
}

/* What each track actually covers, taken from the platform's own lesson data:
   the 24 Arduino episodes in Firestore, and the Front-End / Back-End / CS items in
   the built-in roadmap. Nothing here names a topic the track does not teach. */
const TRACK_SCOPE = {
    "arduino": "From the breadboard up: digital and analog input, PWM and Arduino C++, applied in complete builds, a traffic-light circuit, a reaction game, a DHT11 weather station, distance and flame alarms, an RFID keypad safe, Bluetooth and Wi-Fi control, and a smart-home project.",
    "full stack": "HTML5 and CSS3 with Flexbox, Grid and responsive design; JavaScript, React, Next.js, TypeScript, Sass and Tailwind on the front end; Node.js, Express, PHP, Laravel, Python, Django and MySQL on the back end, with C++, OOP and Git as the foundation.",
    "front end": "Semantic HTML5 and CSS3 with Flexbox, Grid and responsive design; JavaScript through the DOM, async and fetch; React component architecture, Next.js rendering, TypeScript, Sass and Tailwind CSS.",
    "back end": "Node.js and Express building REST APIs; PHP with Laravel for authentication and larger projects; Python with Django for full-stack web apps; and relational database design and querying in MySQL.",
    "platform management": "Running the academy itself: building courses and lessons, publishing and ordering video content, managing student accounts, authoring and grading exams, tracking progress per course, and issuing, numbering and verifying graduation certificates."
};

function trackScope(title){
    return TRACK_SCOPE[String(title || "").trim().toLowerCase()] || "";
}

/* The production address printed on every certificate and encoded in its QR.
   A certificate outlives the session that printed it, so this is a fixed constant
   and never taken from window.location: printing from a preview, a mirror or a
   saved copy must still give the address that works. Change it here, in one place,
   if the domain ever moves. */
const CERT_VERIFY_BASE = "https://code-verse-academy-sigma.vercel.app";

function certVerifyLink(code){
    return CERT_VERIFY_BASE + "/#verify?code=" + encodeURIComponent(code || "");
}

/* Printed and on-screen must show the identical string: the sheet leaves the platform,
   so it carries the full address, scheme included. */
function certVerifyDisplay(){
    return CERT_VERIFY_BASE + "/#verify";
}

function trackCode(name){
    const n = String(name || "").toLowerCase();
    if(n.indexOf("arduino") >= 0) return "AR";
    if(n.indexOf("full") >= 0) return "FS";
    if(n.indexOf("front") >= 0) return "FE";
    if(n.indexOf("back") >= 0) return "BE";
    if(n.indexOf("platform") >= 0 || n.indexOf("management") >= 0 || n.indexOf("admin") >= 0) return "PM";
    const w = String(name || "").trim().split(/\s+/).filter(Boolean);
    const raw = (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || "XX").slice(0,2)).toUpperCase().replace(/[^A-Z]/g,"");
    return (raw + "XX").slice(0,2);
}

/* CVA-<track code>-<year>-<six random characters>. Not sequential: a guessable number
   is a number anyone can enumerate. */
function makeCertNumber(track){
    const chars = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const b = new Uint8Array(6);
    crypto.getRandomValues(b);
    let tail = "";
    for(let i=0;i<6;i++){ tail += chars[b[i] % 32]; }
    return "CVA-" + trackCode(track) + "-" + new Date().getFullYear() + "-" + tail;
}

function certDateText(ts){
    const d = (ts && ts.seconds) ? new Date(ts.seconds * 1000) : new Date();
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
}

function ordinal(n){
    const k = n % 100;
    if(k >= 11 && k <= 13) return n + "th";
    if(n % 10 === 1) return n + "st";
    if(n % 10 === 2) return n + "nd";
    if(n % 10 === 3) return n + "rd";
    return n + "th";
}

/* The single write path for a certificate: an exam pass and an admin issue both land here,
   so both carry the same fields, the same code shape and the same mail state. */
async function issueCertificate(data){
    const code = makeCertCode();
    await setDoc(doc(db, "certificates", code), {
        code: code,
        certNumber: makeCertNumber(data.courseTitle),
        uid: data.uid || null,
        studentId: data.uid || null,
        studentName: data.studentName || "",
        email: data.email || "",
        studentEmail: data.email || "",
        courseId: data.courseId || null,
        courseTitle: data.courseTitle || "",
        courseName: data.courseTitle || "",
        source: data.source || "academy",
        tier: data.tier || "normal",
        note: data.note || "",
        examId: data.examId || null,
        attemptId: data.attemptId || null,
        score: (data.score == null) ? null : data.score,
        total: (data.total == null) ? null : data.total,
        percent: (data.percent == null) ? null : data.percent,
        rank: (data.rank == null) ? null : data.rank,
        issuedAt: serverTimestamp(),
        status: "valid",
        revokedReason: "",
        mailStatus: "pending",
        mailAttempts: 0,
        mailLastError: "",
        mailSentAt: null
    });
    return code;
}

/* One renderer for every certificate, so the printed block never drifts between the
   admin table, the project flow and a student viewing their own. */
/* One fill path for every certificate: the modal, the student's own view, and any
   other place that shows one. Data in, same design out. */
function fillCertificateNode(node, data, stripIds){
    const isExam = data.source === "exam";
    const track = data.courseTitle || "the";
    const pct = (data.percent == null) ? null : Math.round(data.percent);
    const distinguished = data.tier === "distinguished";
    const q = (sel) => node.querySelector(sel);

    q(".cert-subtitle").textContent = "OF COMPLETION" + (distinguished ? " WITH DISTINCTION" : "");
    const nameEl = q(".cert-name");
    const nm = data.studentName || "Student Name";
    nameEl.textContent = nm;
    nameEl.style.fontSize = nm.length > 26 ? "34px" : (nm.length > 18 ? "44px" : "52px");
    q(".cert-track").textContent = String(track).toUpperCase() + " TRACK";
    q(".cert-body").textContent = trackScope(track) || ("In recognition of successful completion of the " + track + " track.");
    q(".cert-status").textContent = isExam
        ? ("FINAL SCORE " + pct + "%" + (data.rank ? " \u00b7 RANKED " + ordinal(data.rank).toUpperCase() : ""))
        : ("ISSUED BY THE ACADEMY" + (distinguished ? " \u00b7 WITH DISTINCTION" : ""));
    q(".cert-issued-date").textContent = data.dateText || certDateText(data.issuedAt);
    q(".cert-verify-code").textContent = data.code || "----";
    q(".cert-number").textContent = data.certNumber || makeCertNumber(track);
    const link = q(".cert-verify-link");
    link.href = certVerifyLink(data.code || "");
    link.textContent = certVerifyDisplay();
    link.target = "_blank";
    link.rel = "noopener";
    renderCertQr(q(".cert-qr"), data.code);
    if(stripIds){
        node.removeAttribute("id");
        node.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
    }
    return node;
}

/* The blank sheet inside the modal is the one true template. A clone must never keep
   its id: getElementById returns the first match in the document, so a student's card
   sitting above the modal would become "the template" and the print button would print
   a blank sheet instead of the student's certificate. */
let certSheetNode = null;
function certSheet(){
    if(!certSheetNode || !document.body.contains(certSheetNode)){
        certSheetNode = document.getElementById("certificatePrintable");
    }
    return certSheetNode;
}

function renderCertificate(data){
    fillCertificateNode(certSheet(), data, false);
    document.getElementById("certModal").classList.add("active");
    setTimeout(fitCertificateSheets, 40);
}

/* The certificate sheet is a fixed 1123x794 design. Scale it down to whatever
   frame it sits in, so it never overflows or gets cropped on a phone. */
function fitCertificateSheets(){
    document.querySelectorAll(".cert-inline-holder").forEach(holder => {
        const sheet = holder.querySelector(".certificate-container");
        if(!sheet) return;
        const avail = Math.max(120, holder.clientWidth - 16);
        const z = Math.min(1, avail / 1123);
        sheet.style.zoom = z;
        holder.style.height = Math.round(794 * z + 16) + "px";
    });
    const modalSheet = document.getElementById("certificatePrintable");
    if(modalSheet && modalSheet.parentElement){
        const box = modalSheet.parentElement;
        const avail = Math.max(120, Math.min(box.clientWidth - 50, window.innerWidth - 48));
        modalSheet.style.zoom = Math.min(1, avail / 1123);
    }
}
let certFitTimer = null;
window.addEventListener("resize", () => {
    clearTimeout(certFitTimer);
    certFitTimer = setTimeout(fitCertificateSheets, 150);
});

function renderCertQr(box, code){
    if(!box) return;
    box.innerHTML = "";
    if(!code || typeof QRCode === "undefined") return;
    try{
        new QRCode(box, {
            text: certVerifyLink(code),
            width: 480, height: 480,
            colorDark: "#0b1526", colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.M
        });
    }catch(e){ console.error(e); }
}

async function loadCertificatesList(){
    if(!document.getElementById("certificatesTableBody")) return;
    const tbody = document.getElementById("certificatesTableBody");
    if(!tbody) return;
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;">جاري تحميل الشهادات...</td></tr>`;
    try{
        const snap = await getDocs(collection(db, "certificates"));
        const rows = snap.docs.map(d => Object.assign({ id: d.id }, d.data()))
            .sort((a,b) => ((b.issuedAt && b.issuedAt.seconds) || 0) - ((a.issuedAt && a.issuedAt.seconds) || 0));
        if(!rows.length){
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;">لا توجد شهادات صادرة بعد.</td></tr>`;
            return;
        }
        tbody.innerHTML = "";
        rows.forEach(c => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td style="font-family:monospace;">${escapeHTML(c.code || c.id)}</td>
                <td>${escapeHTML(c.studentName || c.userName || "")}</td>
                <td>${escapeHTML(c.courseTitle || c.courseName || "")}</td>
                <td>${c.source === "academy" ? "الأكاديمية" : "امتحان"}</td>
                <td>${c.tier === "distinguished" ? "تفوق" : "إتمام"}</td>
                <td dir="ltr" style="text-align:right;">${escapeHTML(certDateText(c.issuedAt))}</td>
                <td>${c.status === "revoked" ? "ملغاة" : "سارية"}</td>
                <td style="white-space:nowrap;">
                    <button class="btn" type="button" data-cert-view="${escapeHTML(c.id)}" style="padding:6px 10px;font-size:12px;">عرض</button>
                    <button class="btn" type="button" data-cert-copy="${escapeHTML(c.code || c.id)}" style="padding:6px 10px;font-size:12px;">نسخ الكود</button>
                    ${c.status === "revoked" ? "" : `<button class="btn btn-danger" type="button" data-cert-revoke="${escapeHTML(c.id)}" style="padding:6px 10px;font-size:12px;">إلغاء</button>`}
                </td>`;
            tbody.appendChild(tr);
        });
        tbody.querySelectorAll("[data-cert-view]").forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute("data-cert-view");
                const d = await getDoc(doc(db, "certificates", id));
                if(d.exists()) renderCertificate(Object.assign({}, d.data(), { code: (d.data().code || id) }));
            };
        });
        tbody.querySelectorAll("[data-cert-copy]").forEach(btn => {
            btn.onclick = () => {
                const id = btn.getAttribute("data-cert-copy");
                if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(id); }
                alert("Certificate code: " + id);
            };
        });
        tbody.querySelectorAll("[data-cert-revoke]").forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute("data-cert-revoke");
                if(!confirm("إلغاء الشهادة " + id + "؟ ستصبح غير صالحة في صفحة التحقق.")) return;
                try{
                    await updateDoc(doc(db, "certificates", id), { status: "revoked", revokedReason: "Revoked from the dashboard", revokedAt: serverTimestamp() });
                    await loadCertificatesList();
                }catch(e){ alert("تعذر الإلغاء: " + e.message); }
            };
        });
    }catch(e){
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#ff8f8f;">تعذر تحميل الشهادات: ${escapeHTML(e.message)}</td></tr>`;
    }
}

/* Manual issuance: admin only, no exam, recorded as issued by the academy. */
const manualCertForm = document.getElementById("manualCertForm");
if(manualCertForm){
    manualCertForm.onsubmit = async (e) => {
        e.preventDefault();
        const sel = document.getElementById("manualCertStudent");
        const opt = sel.options[sel.selectedIndex];
        const msg = document.getElementById("manualCertMessage");
        if(!opt || !opt.value){ msg.textContent = "اختر الطالب أولاً."; return; }
        const courseTitle = document.getElementById("manualCertCourse").value.trim();
        if(!courseTitle){ msg.textContent = "اكتب اسم المسار."; return; }
        const uid = opt.value;
        const studentName = opt.getAttribute("data-name") || "";
        const email = opt.getAttribute("data-email") || "";
        const distinguished = document.getElementById("manualCertDistinguished").checked;
        const note = document.getElementById("manualCertNote").value.trim();
        msg.textContent = "جاري الإصدار...";
        try{
            const dupSnap = await getDocs(query(collection(db, "certificates"), where("uid", "==", uid)));
            const dup = dupSnap.docs.map(d => Object.assign({ id: d.id }, d.data()))
                .find(c => c.status === "valid" && String(c.courseTitle || "").trim().toLowerCase() === courseTitle.toLowerCase());
            if(dup){
                if(!confirm("لدى هذا الطالب شهادة سارية لنفس المسار (" + dup.id + "). إلغاؤها وإصدار شهادة جديدة؟")){ msg.textContent = ""; return; }
                await updateDoc(doc(db, "certificates", dup.id), { status: "revoked", revokedReason: "Superseded by a new certificate", revokedAt: serverTimestamp() });
            }
            const code = await issueCertificate({
                uid, studentName, email, courseTitle,
                source: "academy",
                tier: distinguished ? "distinguished" : "normal",
                note
            });
            msg.textContent = "تم إصدار الشهادة: " + code;
            document.getElementById("manualCertCourse").value = "";
            document.getElementById("manualCertNote").value = "";
            document.getElementById("manualCertDistinguished").checked = false;
            await loadCertificatesList();
            renderCertificate({ studentName, courseTitle, code, source: "academy", tier: distinguished ? "distinguished" : "normal" });
        }catch(err){
            msg.textContent = "تعذر الإصدار: " + err.message;
        }
    };
}

/* Public verification: reads one certificate by code and nothing else. */
const verifyForm = document.getElementById("verifyForm");
if(verifyForm){
    verifyForm.onsubmit = async (e) => {
        e.preventDefault();
        const code = normalizeCertCode(document.getElementById("verifyCodeInput").value);
        const box = document.getElementById("verifyResult");
        if(!code){ box.innerHTML = `<div style="color:#ff8f8f;">اكتب كود الشهادة.</div>`; return; }
        box.innerHTML = `<div style="color:#aab4c4;">جاري التحقق...</div>`;
        try{
            const found = await findCertificate(code);
            if(!found){
                box.innerHTML = `<div class="card" style="border:1px solid #ff8f8f;text-align:center;">
                    <div style="color:#ff8f8f;font-weight:bold;font-size:16px;">لا توجد شهادة بهذا الكود</div>
                    <div style="color:#aab4c4;font-size:13px;margin-top:6px;">تأكد من الكود المطبوع على الشهادة ثم أعد المحاولة.</div>
                </div>`;
                return;
            }
            const c = found.data;
            const revoked = c.status === "revoked";
            const basis = c.source === "academy"
                ? "Issued directly by the Academy"
                : ("Passed the course examination" + (c.percent != null ? " with a score of " + Math.round(c.percent) + "%" : "") + (c.rank ? ", ranked " + ordinal(c.rank) : ""));
            box.innerHTML = `<div class="card" style="border:1px solid ${revoked ? "#ff8f8f" : "#3ddc97"};">
                <div style="font-weight:bold;font-size:16px;color:${revoked ? "#ff8f8f" : "#3ddc97"};margin-bottom:10px;">${revoked ? "شهادة ملغاة" : "شهادة صحيحة وسارية"}</div>
                <div style="color:#fff;font-size:16px;margin-bottom:4px;">${escapeHTML(c.studentName || "")}</div>
                <div style="color:#d9ad55;font-size:14px;margin-bottom:10px;">${escapeHTML(c.courseTitle || "")}</div>
                <div style="color:#aab4c4;font-size:13px;">${escapeHTML(basis)}</div>
                <div style="color:#aab4c4;font-size:13px;">Date of issue: ${escapeHTML(certDateText(c.issuedAt))}</div>
                ${c.tier === "distinguished" ? `<div style="color:#d9ad55;font-size:13px;">Certificate with distinction</div>` : ""}
                ${revoked && c.revokedReason ? `<div style="color:#ff8f8f;font-size:12px;margin-top:6px;">Reason: ${escapeHTML(c.revokedReason)}</div>` : ""}
                ${c.certNumber ? `<div style="color:#aab4c4;font-size:12px;margin-top:8px;">Certificate number: <span style="font-family:monospace;color:#fff;">${escapeHTML(c.certNumber)}</span></div>` : ""}
                <div style="color:#777;font-size:11px;margin-top:10px;font-family:monospace;">Verification code: ${escapeHTML(c.code || code)}</div>
            </div>`;
        }catch(err){
            box.innerHTML = `<div style="color:#ff8f8f;">تعذر التحقق: ${escapeHTML(err.message)}</div>`;
        }
    };
    /* Scanning a second certificate, or opening another verify link in the same tab,
       changes only the hash, so re-run the check instead of leaving the old result on screen. */
    function verifyFromHash(){
        const m = (location.hash || "").match(/code=([^&]+)/) || (location.search || "").match(/[?&]code=([^&]+)/);
        if(!m || !m[1]) return;
        document.getElementById("verifyCodeInput").value = decodeURIComponent(m[1]);
        verifyForm.dispatchEvent(new Event("submit"));
    }
    verifyFromHash();
    window.addEventListener("hashchange", verifyFromHash);
}



/* ================= STUDENT CERTIFICATES (inside the platform) ================= */
/* Reads the signed-in student's real issued records and renders each one in the page,
   with the same design, code, link and QR as the printed sheet. Nothing here is a
   preview: whatever code and certificate number the record holds is what is shown. */
async function loadMyCertificates(){
    if(!document.getElementById("myCertsList")) return;
    const box = document.getElementById("myCertsList");
    if(!box) return;
    const user = auth.currentUser;
    if(!user){
        box.innerHTML = `
            <div class="card" style="text-align:center;padding:30px 20px;">
                <div style="font-size:42px;line-height:1;margin-bottom:12px;">🎖️</div>
                <h3 style="color:#d9ad55;margin:0 0 10px;">شهاداتك هتظهر هنا</h3>
                <p style="color:#aab4c4;font-size:14px;line-height:1.95;margin:0 auto 18px;max-width:560px;">
                    سجّل دخولك وهتلاقي في الصفحة دي كل شهادة صادرة لك من الأكاديمية: شهادة إتمام أو شهادة تفوق،
                    ومعاها كود تحقق خاص بيها. تقدر تحمّلها صورة بجودة عالية (PNG) أو PDF، أو تطبعها في أي وقت،
                    وأي حد يقدر يتأكد منها من صفحة «التحقق من شهادة».
                    لو لسه معندكش شهادة، اجتز امتحان مسارك أو سلّم مشروعك وهتطلع لك تلقائيًا.
                </p>
                <button class="btn btn-gold" type="button" id="certsGuestLoginBtn" style="min-width:230px;">سجّل دخول لعرض شهاداتك 🔐</button>
            </div>`;
        const guestLoginBtn = document.getElementById("certsGuestLoginBtn");
        if(guestLoginBtn){
            guestLoginBtn.onclick = () => {
                if(loginMessage) loginMessage.textContent = "";
                loginModal.classList.add("active");
            };
        }
        return;
    }
    box.innerHTML = '<div class="card" style="text-align:center;color:#aab4c4;">جاري تحميل شهاداتك...</div>';
    try{
        const snap = await getDocs(query(collection(db, "certificates"), where("uid", "==", user.uid)));
        const certs = snap.docs.map(d => Object.assign({}, d.data(), { code: d.data().code || d.id }))
            .filter(c => c.status !== "revoked")
            .sort((a, b) => ((b.issuedAt && b.issuedAt.seconds) || 0) - ((a.issuedAt && a.issuedAt.seconds) || 0));
        if(!certs.length){
            box.innerHTML = '<div class="card" style="text-align:center;color:#aab4c4;">لا توجد شهادات صادرة لك بعد. اجتز امتحان مسارك أو سلّم مشروعك.</div>';
            return;
        }
        box.innerHTML = "";
        certs.forEach(c => box.appendChild(certificateCard(c)));
        fitCertificateSheets();
        setTimeout(fitCertificateSheets, 300);
    }catch(err){
        box.innerHTML = `<div class="card" style="text-align:center;color:#ff8f8f;">تعذر تحميل الشهادات: ${escapeHTML(err.message)}</div>`;
    }
}

function certificateCard(cert){
    const wrap = document.createElement("div");
    wrap.className = "card";
    wrap.style.cssText = "margin-bottom:18px;padding:14px;";

    const bar = document.createElement("div");
    bar.style.cssText = "display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:12px;";
    bar.innerHTML = `
        <div>
            <div style="color:#fff;font-weight:bold;font-size:15px;">${escapeHTML(cert.courseTitle || "")}</div>
            <div style="color:#aab4c4;font-size:12px;margin-top:4px;">
                كود التحقق: <span style="font-family:monospace;color:#d9ad55;">${escapeHTML(cert.code || "")}</span>
                ${cert.certNumber ? ` · رقم الشهادة: <span style="font-family:monospace;color:#d9ad55;">${escapeHTML(cert.certNumber)}</span>` : ""}
            </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-gold" type="button" data-cert-download>تحميل الشهادة 4K (PNG أو PDF) ⬇️</button>
            <button class="btn" type="button" data-cert-print>طباعة 🖨️</button>
            <button class="btn" type="button" data-cert-open>صفحة التحقق 🔎</button>
        </div>`;
    wrap.appendChild(bar);

    const holder = document.createElement("div");
    holder.className = "cert-inline-holder";
    holder.appendChild(fillCertificateNode(certSheet().cloneNode(true), cert, true));
    wrap.appendChild(holder);

    bar.querySelector("[data-cert-download]").onclick = () => {
        renderCertificate(cert);
    };
    bar.querySelector("[data-cert-print]").onclick = () => {
        renderCertificate(cert);
        setTimeout(() => window.print(), 600);
    };
    bar.querySelector("[data-cert-open]").onclick = () => {
        window.open(certVerifyLink(cert.code), "_blank", "noopener");
    };
    return wrap;
}

/* ================= PROGRESS (PASS 3) ================= */
/* Firestore holds how far a student got in a course, one document per student and
   course. localStorage stays as the instant cache so the lesson list opens with no
   flash and keeps working offline; Firestore is what the dashboard reads and what
   survives a device change. */
const PROGRESS_COLLECTION = "progress";

function progressDocId(uid, courseId){
    return String(uid) + "__" + String(courseId);
}

async function saveCourseProgress(payload){
    const user = auth.currentUser;
    if(!user || !payload.courseId) return null;
    const total = Math.max(0, Number(payload.totalLessons) || 0);
    const opened = Math.max(0, Math.min(Number(payload.openedCount) || 0, total));
    const data = {
        uid: user.uid,
        studentName: user.displayName || "طالب",
        studentEmail: user.email || "",
        courseId: payload.courseId,
        courseTitle: payload.courseTitle || "",
        openedCount: opened,
        totalLessons: total,
        percent: total ? Math.round((opened / total) * 100) : 0,
        updatedAt: serverTimestamp()
    };
    try{
        await setDoc(doc(db, PROGRESS_COLLECTION, progressDocId(user.uid, payload.courseId)), data, { merge: true });
        return data;
    }catch(err){
        console.warn("progress save failed:", err.message);
        return null;
    }
}

async function loadCourseProgress(uid, courseId){
    if(!uid || !courseId) return null;
    try{
        const snap = await getDoc(doc(db, PROGRESS_COLLECTION, progressDocId(uid, courseId)));
        return snap.exists() ? snap.data() : null;
    }catch(err){ return null; }
}

/* ================= EXAMS (PASS 2) ================= */
let examsCache = [];
let currentExam = null;
let examStartedAt = null;
let examTimerHandle = null;

/* ---- the grading seam -------------------------------------------------
   One function owns a whole attempt: grading, the attempt record, the rank,
   the certificate on a pass. Today it grades in the browser, which is why the
   answer key sits in the exam document. Moving it to the server replaces this
   body with an HTTPS function call that returns the same object; nothing in the
   UI, the attempt shape or the certificate path changes. */
async function submitAttempt(payload){
    const examId = payload.examId;
    const answers = payload.answers || [];
    const examSnap = await getDoc(doc(db, "exams", examId));
    if(!examSnap.exists()) throw new Error("الامتحان غير موجود");
    const exam = examSnap.data();
    const questions = Array.isArray(exam.questions) ? exam.questions : [];
    if(!questions.length) throw new Error("هذا الامتحان بدون أسئلة");

    let score = 0, total = 0;
    questions.forEach((q, i) => {
        const pts = Number(q.points) > 0 ? Number(q.points) : 1;
        total += pts;
        if(Number(answers[i]) === Number(q.answer)) score += pts;
    });
    const percent = total ? Math.round((score / total) * 1000) / 10 : 0;
    const passPercent = Number(exam.passPercent) || 60;
    const passed = percent >= passPercent;
    const user = auth.currentUser;
    const uid = user ? user.uid : (payload.uid || null);
    const studentName = (user && user.displayName) || payload.studentName || "طالب";
    const email = (user && user.email) || payload.email || "";

    let rank = null;
    if(passed){
        const all = await getDocs(query(collection(db, "attempts"), where("examId", "==", examId)));
        let higher = 0;
        all.forEach(d => {
            const a = d.data();
            if(a.passed && Number(a.percent) > percent) higher++;
        });
        rank = higher + 1;
    }
    const distinguishPercent = Number(exam.distinguishPercent) || 90;
    const tier = (passed && percent >= distinguishPercent) ? "distinguished" : "normal";
    const courseTitle = exam.courseTitle || exam.title || "";

    const attemptRef = await addDoc(collection(db, "attempts"), {
        uid: uid,
        studentName: studentName,
        email: email,
        examId: examId,
        examTitle: exam.title || "",
        courseId: exam.courseId || null,
        courseTitle: courseTitle,
        answers: answers,
        score: score,
        total: total,
        percent: percent,
        passPercent: passPercent,
        passed: passed,
        rank: rank,
        tier: tier,
        startedAt: payload.startedAt || null,
        submittedAt: serverTimestamp()
    });

    let certificate = null;
    if(passed && uid){
        /* One valid exam certificate per course. A better pass replaces it; a worse
           or equal one reuses the certificate the student already holds. */
        let best = null;
        const prior = await getDocs(query(collection(db, "certificates"), where("uid", "==", uid)));
        prior.forEach(d => {
            const c = d.data();
            if(c.status === "revoked" || c.source !== "exam") return;
            if((c.courseTitle || "") !== courseTitle) return;
            if(!best || Number(c.percent || 0) < Number(best.data.percent || 0)) best = { id: d.id, data: c };
        });
        if(best && Number(best.data.percent || 0) >= percent){
            certificate = Object.assign({}, best.data, { code: best.data.code || best.id });
        } else {
            if(best){
                await updateDoc(doc(db, "certificates", best.id), {
                    status: "revoked",
                    revokedReason: "Superseded by a better exam result",
                    revokedAt: serverTimestamp()
                });
            }
            const newCode = await issueCertificate({
                uid: uid,
                studentName: studentName,
                email: email,
                courseId: exam.courseId || null,
                courseTitle: courseTitle,
                source: "exam",
                tier: tier,
                examId: examId,
                attemptId: attemptRef.id,
                score: score,
                total: total,
                percent: percent,
                rank: rank,
                note: "Exam pass"
            });
            const fresh = await getDoc(doc(db, "certificates", newCode));
            if(fresh.exists()) certificate = Object.assign({}, fresh.data(), { code: newCode });
        }
    }
    return {
        attemptId: attemptRef.id,
        score: score, total: total, percent: percent,
        passed: passed, rank: rank, tier: tier,
        certificate: certificate
    };
}

/* ---- student side ---- */
async function examAttemptCount(examId, uid){
    const snap = await getDocs(query(collection(db, "attempts"), where("uid", "==", uid), where("examId", "==", examId)));
    return snap.size;
}

function examCardEl(exam){
    const el = document.createElement("div");
    el.className = "card";
    const qCount = Array.isArray(exam.questions) ? exam.questions.length : 0;
    const cap = Number(exam.attemptCap) || 3;
    el.innerHTML = `
        <h3 style="color:#d9ad55;margin-bottom:6px;">${escapeHTML(exam.title || "امتحان")}</h3>
        <p style="color:#aab4c4;font-size:13px;margin:0 0 8px;">${escapeHTML(exam.courseTitle || "")}</p>
        <p style="color:#cfd6e4;font-size:13px;margin:0 0 4px;">عدد الأسئلة: ${qCount} · النجاح ${escapeHTML(String(exam.passPercent || 60))}% · التفوق ${escapeHTML(String(exam.distinguishPercent || 90))}%</p>
        <p style="color:#aab4c4;font-size:12px;margin:0 0 4px;">${Number(exam.minutes) > 0 ? "مدة الامتحان: " + escapeHTML(String(exam.minutes)) + " دقيقة · " : ""}سقف المحاولات: ${escapeHTML(String(cap))}</p>
        <p style="color:#aab4c4;font-size:12px;margin:0 0 12px;" data-exam-uses="${escapeHTML(exam.id)}">سقف المحاولات: ${escapeHTML(String(cap))}</p>
        <button class="btn btn-gold" type="button" style="width:100%;" data-exam-start="${escapeHTML(exam.id)}">ابدأ الامتحان ▶️</button>`;
    return el;
}

async function loadExamsSection(){
    if(!document.getElementById("examsList")) return;
    const box = document.getElementById("examsList");
    if(!box) return;
    try{
        const snap = await getDocs(collection(db, "exams"));
        examsCache = snap.docs.map(d => Object.assign({ id: d.id }, d.data()))
            .filter(e => e.published !== false)
            .sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "ar"));
        if(!examsCache.length){
            box.innerHTML = `<div class="card" style="text-align:center;color:#aab4c4;">لا توجد امتحانات منشورة بعد.</div>`;
            return;
        }
        box.innerHTML = "";
        examsCache.forEach(exam => box.appendChild(examCardEl(exam)));
        box.querySelectorAll("[data-exam-start]").forEach(btn => {
            btn.onclick = () => startExam(btn.getAttribute("data-exam-start"));
        });
        refreshExamAttemptCounts();
    }catch(err){
        box.innerHTML = `<div class="card" style="text-align:center;color:#ff8f8f;">تعذر تحميل الامتحانات: ${escapeHTML(err.message)}</div>`;
    }
}

async function refreshExamAttemptCounts(){
    if(!document.getElementById("examsList")) return;
    const user = auth.currentUser;
    for(const exam of examsCache){
        const note = document.querySelector(`[data-exam-uses="${exam.id}"]`);
        const btn = document.querySelector(`[data-exam-start="${exam.id}"]`);
        if(!note) continue;
        const cap = Number(exam.attemptCap) || 3;
        if(!user){
            note.textContent = `سقف المحاولات: ${cap} · سجّل الدخول لتقدم الامتحان`;
            continue;
        }
        try{
            const used = await examAttemptCount(exam.id, user.uid);
            note.textContent = `محاولاتك: ${used} من ${cap}`;
            if(btn){
                if(used >= cap){
                    btn.disabled = true;
                    btn.textContent = "استنفدت المحاولات ⛔";
                    btn.style.opacity = ".55";
                } else {
                    btn.disabled = false;
                    btn.textContent = `ابدأ الامتحان ▶️ (محاولة ${used + 1} من ${cap})`;
                    btn.style.opacity = "1";
                }
            }
        }catch(err){ /* keep the static line */ }
    }
}

function renderExamQuestions(exam){
    const box = document.getElementById("examQuestions");
    box.innerHTML = (exam.questions || []).map((q, i) => `
        <div class="card" style="margin-bottom:12px;">
            <div style="font-weight:bold;color:#fff;margin-bottom:10px;">${i + 1}. ${escapeHTML(q.text || "")}</div>
            ${(q.choices || []).map((c, ci) => `
                <label style="display:flex;gap:10px;align-items:flex-start;color:#cfd6e4;font-size:14px;margin:6px 0;cursor:pointer;">
                    <input type="radio" name="q_${i}" value="${ci}" style="margin-top:4px;">
                    <span>${escapeHTML(c)}</span>
                </label>`).join("")}
        </div>`).join("");
}

function stopExamTimer(){
    if(examTimerHandle){ clearInterval(examTimerHandle); examTimerHandle = null; }
    const el = document.getElementById("examTimer");
    if(el) el.textContent = "";
}

async function startExam(examId){
    const exam = examsCache.find(e => e.id === examId);
    if(!exam) return;
    const user = auth.currentUser;
    if(!user){ loginModal.classList.add("active"); return; }
    const cap = Number(exam.attemptCap) || 3;
    let used = 0;
    try{ used = await examAttemptCount(examId, user.uid); }catch(err){ used = 0; }
    if(used >= cap){
        alert("استنفدت عدد المحاولات المسموح بها لهذا الامتحان (" + cap + ").");
        return;
    }
    currentExam = exam;
    examStartedAt = Date.now();
    document.getElementById("examModalTitle").textContent = exam.title || "الامتحان";
    document.getElementById("examModalMeta").textContent =
        `${exam.courseTitle || ""} · عدد الأسئلة: ${(exam.questions || []).length} · النجاح ${exam.passPercent || 60}% · المحاولة ${used + 1} من ${cap}`;
    renderExamQuestions(exam);
    const res = document.getElementById("examResult");
    res.style.display = "none"; res.innerHTML = "";
    document.getElementById("examForm").style.display = "block";
    document.getElementById("examMessage").textContent = "";
    document.getElementById("examModal").classList.add("active");
    stopExamTimer();
    const minutes = Number(exam.minutes) || 0;
    if(minutes > 0){
        const ends = Date.now() + minutes * 60000;
        const tick = () => {
            const left = ends - Date.now();
            const el = document.getElementById("examTimer");
            if(left <= 0){
                stopExamTimer();
                document.getElementById("examForm").requestSubmit();
                return;
            }
            const m = Math.floor(left / 60000), sec = Math.floor((left % 60000) / 1000);
            if(el) el.textContent = `⏳ ${m}:${String(sec).padStart(2, "0")}`;
        };
        tick();
        examTimerHandle = setInterval(tick, 1000);
    }
}

function showExamResult(r){
    const box = document.getElementById("examResult");
    document.getElementById("examForm").style.display = "none";
    box.style.display = "block";
    box.innerHTML = `
        <div class="card" style="text-align:center;">
            <div style="color:${r.passed ? "#3ddc97" : "#ff8f8f"};font-weight:bold;font-size:18px;">${r.passed ? "نجحت ✅" : "لم تنجح ❌"}</div>
            <div style="color:#fff;font-size:30px;font-weight:bold;margin:10px 0;">${r.percent}%</div>
            <div style="color:#aab4c4;font-size:14px;">${r.score} من ${r.total} درجة</div>
            ${r.rank ? `<div style="color:#d9ad55;font-size:14px;margin-top:8px;">ترتيبك على هذا الامتحان: ${r.rank}</div>` : ""}
            ${r.tier === "distinguished" ? `<div style="color:#d9ad55;font-size:14px;margin-top:4px;">شهادة تفوق</div>` : ""}
            ${r.certificate ? `<button class="btn btn-gold" type="button" id="showPassedCert" style="width:100%;margin-top:14px;">عرض الشهادة 📜</button>` : ""}
        </div>`;
    if(r.certificate){
        const b = document.getElementById("showPassedCert");
        b.onclick = () => renderCertificate(r.certificate);
    }
    refreshExamAttemptCounts();
    loadCertificatesList();
    loadMyCertificates();
}

/* ---- admin authoring ---- */
let examDraftQuestions = [];
let examEditingId = null;

async function fillExamCourseSelect(){
    const sel = document.getElementById("examAdminCourse");
    if(!sel) return;
    try{
        const snap = await getDocs(collection(db, "courses"));
        const rows = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
        sel.innerHTML = '<option value="">اختر الكورس...</option>' + rows.map(c => {
            const titleEn = c.titleEn || c.title || c.name || "Course";
            return `<option value="${escapeHTML(c.id)}" data-title="${escapeHTML(titleEn)}">${escapeHTML(c.title || titleEn)}</option>`;
        }).join("");
    }catch(err){
        sel.innerHTML = '<option value="">تعذر تحميل الكورسات</option>';
    }
}

function renderExamDraftQuestions(){
    const box = document.getElementById("examQuestionDraft");
    if(!box) return;
    if(!examDraftQuestions.length){
        box.innerHTML = '<p style="color:#aab4c4;font-size:13px;">لم تُضف أسئلة بعد.</p>';
        return;
    }
    box.innerHTML = examDraftQuestions.map((q, i) => `
        <div style="background:#080f1d;border:1px solid #233044;border-radius:10px;padding:10px;margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
                <div style="color:#fff;font-size:13px;font-weight:bold;">${i + 1}. ${escapeHTML(q.text)}</div>
                <button class="btn btn-danger" type="button" data-q-remove="${i}" style="padding:4px 8px;font-size:12px;">حذف</button>
            </div>
            <div style="color:#aab4c4;font-size:12px;margin-top:6px;">${q.choices.map((c, ci) => `${ci === q.answer ? "✅ " : "• "}${escapeHTML(c)}`).join(" &nbsp; ")}</div>
        </div>`).join("");
    box.querySelectorAll("[data-q-remove]").forEach(btn => {
        btn.onclick = () => {
            examDraftQuestions.splice(Number(btn.getAttribute("data-q-remove")), 1);
            renderExamDraftQuestions();
        };
    });
}

async function loadAdminExams(){
    const tbody = document.getElementById("adminExamsTableBody");
    if(!tbody) return;
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">جاري تحميل الامتحانات...</td></tr>`;
    try{
        const snap = await getDocs(collection(db, "exams"));
        const rows = snap.docs.map(d => Object.assign({ id: d.id }, d.data()))
            .sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "ar"));
        if(!rows.length){
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">لا توجد امتحانات بعد.</td></tr>`;
            return;
        }
        tbody.innerHTML = "";
        rows.forEach(e => {
            const tr = document.createElement("tr");
            const qCount = Array.isArray(e.questions) ? e.questions.length : 0;
            tr.innerHTML = `
                <td>${escapeHTML(e.title || "")}</td>
                <td>${escapeHTML(e.courseTitle || "")}</td>
                <td>${qCount}</td>
                <td>${escapeHTML(String(e.passPercent || 60))}%</td>
                <td>${escapeHTML(String(e.attemptCap || 3))}</td>
                <td>${e.published === false ? "مخفي" : "منشور"}</td>
                <td style="white-space:nowrap;">
                    <button class="btn" type="button" data-exam-edit="${escapeHTML(e.id)}" style="padding:6px 10px;font-size:12px;">تعديل</button>
                    <button class="btn" type="button" data-exam-toggle="${escapeHTML(e.id)}" style="padding:6px 10px;font-size:12px;">${e.published === false ? "نشر" : "إخفاء"}</button>
                    <button class="btn btn-danger" type="button" data-exam-del="${escapeHTML(e.id)}" style="padding:6px 10px;font-size:12px;">حذف</button>
                </td>`;
            tbody.appendChild(tr);
        });
        tbody.querySelectorAll("[data-exam-edit]").forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute("data-exam-edit");
                const snap2 = await getDoc(doc(db, "exams", id));
                if(!snap2.exists()) return;
                const e = snap2.data();
                examEditingId = id;
                examDraftQuestions = Array.isArray(e.questions) ? e.questions.map(q => ({
                    text: q.text, choices: q.choices.slice(), answer: Number(q.answer) || 0, points: Number(q.points) || 1
                })) : [];
                document.getElementById("examAdminTitle").value = e.title || "";
                const sel = document.getElementById("examAdminCourse");
                if(sel && e.courseId) sel.value = e.courseId;
                document.getElementById("examAdminPass").value = e.passPercent || 60;
                document.getElementById("examAdminDist").value = e.distinguishPercent || 90;
                document.getElementById("examAdminCap").value = e.attemptCap || 3;
                document.getElementById("examAdminMinutes").value = e.minutes || 0;
                document.getElementById("examAdminPublished").checked = e.published !== false;
                renderExamDraftQuestions();
                document.getElementById("examAdminMessage").textContent = "جاري تعديل: " + (e.title || id);
                document.getElementById("examAdminForm").scrollIntoView({ block: "center" });
            };
        });
        tbody.querySelectorAll("[data-exam-toggle]").forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute("data-exam-toggle");
                const snap3 = await getDoc(doc(db, "exams", id));
                if(!snap3.exists()) return;
                await updateDoc(doc(db, "exams", id), { published: snap3.data().published === false });
                await loadAdminExams();
                await loadExamsSection();
            };
        });
        tbody.querySelectorAll("[data-exam-del]").forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute("data-exam-del");
                if(!confirm("حذف هذا الامتحان نهائياً؟ المحاولات المسجلة تبقى في السجل.")) return;
                await deleteDoc(doc(db, "exams", id));
                if(examEditingId === id){ examEditingId = null; examDraftQuestions = []; renderExamDraftQuestions(); }
                await loadAdminExams();
                await loadExamsSection();
            };
        });
    }catch(err){
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#ff8f8f;">تعذر التحميل: ${escapeHTML(err.message)}</td></tr>`;
    }
}

(function wireExamAdmin(){
    const form = document.getElementById("examAdminForm");
    if(!form) return;
    const msg = document.getElementById("examAdminMessage");

    document.getElementById("addQuestionBtn").onclick = () => {
        const text = document.getElementById("qText").value.trim();
        const choices = Array.from(document.querySelectorAll(".qChoice")).map(i => i.value.trim());
        const answer = Number(document.getElementById("qCorrect").value);
        if(!text){ msg.textContent = "اكتب نص السؤال."; return; }
        if(choices.some(c => !c)){ msg.textContent = "اكتب الاختيارات الأربعة."; return; }
        examDraftQuestions.push({ text: text, choices: choices, answer: answer, points: 1 });
        document.getElementById("qText").value = "";
        document.querySelectorAll(".qChoice").forEach(i => i.value = "");
        document.getElementById("qCorrect").value = "0";
        msg.textContent = "تمت إضافة السؤال (" + examDraftQuestions.length + " في الامتحان).";
        renderExamDraftQuestions();
    };

    document.getElementById("examAdminReset").onclick = () => {
        examEditingId = null;
        examDraftQuestions = [];
        form.reset();
        document.getElementById("examAdminPass").value = 60;
        document.getElementById("examAdminDist").value = 90;
        document.getElementById("examAdminCap").value = 3;
        document.getElementById("examAdminMinutes").value = 0;
        document.getElementById("examAdminPublished").checked = true;
        renderExamDraftQuestions();
        msg.textContent = "نموذج جديد.";
    };

    form.onsubmit = async (ev) => {
        ev.preventDefault();
        const sel = document.getElementById("examAdminCourse");
        const courseId = sel.value;
        const courseTitle = sel.options[sel.selectedIndex] ? (sel.options[sel.selectedIndex].dataset.title || "") : "";
        const title = document.getElementById("examAdminTitle").value.trim();
        if(!title){ msg.textContent = "اكتب اسم الامتحان."; return; }
        if(!courseId){ msg.textContent = "اختر الكورس."; return; }
        if(!examDraftQuestions.length){ msg.textContent = "أضف سؤالاً واحداً على الأقل."; return; }
        const data = {
            title: title,
            courseId: courseId,
            courseTitle: courseTitle,
            passPercent: Number(document.getElementById("examAdminPass").value) || 60,
            distinguishPercent: Number(document.getElementById("examAdminDist").value) || 90,
            attemptCap: Number(document.getElementById("examAdminCap").value) || 3,
            minutes: Number(document.getElementById("examAdminMinutes").value) || 0,
            published: document.getElementById("examAdminPublished").checked,
            questions: examDraftQuestions,
            updatedAt: serverTimestamp()
        };
        try{
            if(examEditingId){
                await updateDoc(doc(db, "exams", examEditingId), data);
                msg.textContent = "تم تحديث الامتحان.";
            } else {
                data.createdAt = serverTimestamp();
                await addDoc(collection(db, "exams"), data);
                msg.textContent = "تم إنشاء الامتحان.";
            }
            examEditingId = null;
            examDraftQuestions = [];
            form.reset();
            document.getElementById("examAdminPass").value = 60;
            document.getElementById("examAdminDist").value = 90;
            document.getElementById("examAdminCap").value = 3;
            document.getElementById("examAdminMinutes").value = 0;
            document.getElementById("examAdminPublished").checked = true;
            renderExamDraftQuestions();
            await loadAdminExams();
            await loadExamsSection();
        }catch(err){
            msg.textContent = "تعذر الحفظ: " + err.message;
        }
    };
    renderExamDraftQuestions();
})();

(function wireExamTaking(){
    const form = document.getElementById("examForm");
    if(!form) return;
    form.onsubmit = async (ev) => {
        ev.preventDefault();
        if(!currentExam) return;
        const msg = document.getElementById("examMessage");
        const answers = [];
        const qs = currentExam.questions || [];
        for(let i = 0; i < qs.length; i++){
            const picked = document.querySelector(`input[name="q_${i}"]:checked`);
            if(!picked){ msg.textContent = "أجب عن كل الأسئلة قبل التسليم."; return; }
            answers.push(Number(picked.value));
        }
        msg.textContent = "جاري التصحيح...";
        stopExamTimer();
        try{
            const r = await submitAttempt({ examId: currentExam.id, answers: answers, startedAt: examStartedAt });
            showExamResult(r);
        }catch(err){
            msg.textContent = "تعذر التسليم: " + err.message;
        }
    };
    const closeBtn = document.getElementById("closeExamModal");
    if(closeBtn) closeBtn.onclick = () => {
        stopExamTimer();
        document.getElementById("examModal").classList.remove("active");
    };
})();

// INITIALIZE APP
loadSiteSettings();
loadExamsSection();
loadMyCertificates();


/* ================= INSTALL + NOTIFICATIONS (PWA) ================= */
(function initInstallAndNotifications(){
    const installBtn = document.getElementById("installAppBtn");
    const notifBtn = document.getElementById("enableNotifBtn");
    let deferredPrompt = null;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);

    if(installBtn){
        if(!standalone && isIOS) installBtn.style.display = "block";
        window.addEventListener("beforeinstallprompt", (e) => {
            e.preventDefault();
            deferredPrompt = e;
            if(!standalone) installBtn.style.display = "block";
        });
        window.addEventListener("appinstalled", () => {
            deferredPrompt = null;
            installBtn.style.display = "none";
        });
        installBtn.onclick = async () => {
            if(deferredPrompt){
                deferredPrompt.prompt();
                try{ await deferredPrompt.userChoice; }catch(err){}
                deferredPrompt = null;
                return;
            }
            if(isIOS){
                alert("لتثبيت التطبيق على الآيفون:\n1) افتح الصفحة في Safari\n2) اضغط زر المشاركة (المربع بالسهم)\n3) اختر \"إضافة إلى الشاشة الرئيسية\"");
            }else{
                alert("من قائمة المتصفح اختر \"تثبيت التطبيق\" أو \"إضافة إلى الشاشة الرئيسية\".");
            }
        };
    }

    if(notifBtn){
        if("Notification" in window && "serviceWorker" in navigator){
            notifBtn.style.display = "block";
            if(Notification.permission === "granted") notifBtn.textContent = "🔔 الإشعارات مفعّلة";
        }
        notifBtn.onclick = async () => {
            if(!("Notification" in window)){ alert("المتصفح لا يدعم الإشعارات."); return; }
            if(isIOS && !standalone){
                alert("على الآيفون: ثبّت التطبيق على الشاشة الرئيسية الأول (زر تثبيت التطبيق)، وبعدها افتحه من الأيقونة وشغّل الإشعارات من هناك.");
                return;
            }
            let perm = Notification.permission;
            if(perm !== "granted") perm = await Notification.requestPermission();
            if(perm !== "granted"){ alert("الإشعارات مرفوضة. فعّلها من إعدادات المتصفح لهذا الموقع."); return; }
            const cfg = window.CV_CONFIG || {};
            if(!cfg.fcmVapidKey){
                notifBtn.textContent = "🔔 الإشعارات (تحتاج مفتاح)";
                alert("الإشعارات جاهزة على الجهاز، لكن مفتاح الإرسال (VAPID) لسه مش مضاف للمنصة.");
                return;
            }
            try{
                const { getMessaging, getToken, onMessage } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js");
                const messaging = getMessaging(app);
                const reg = await navigator.serviceWorker.ready;
                const token = await getToken(messaging, { vapidKey: cfg.fcmVapidKey, serviceWorkerRegistration: reg });
                if(token){
                    notifBtn.textContent = "🔔 الإشعارات مفعّلة";
                    console.log("FCM token:", token);
                    if(typeof window.cvOnPushToken === "function"){ window.cvOnPushToken(token); }
                    alert("تم تشغيل الإشعارات على هذا الجهاز.");
                }else{
                    alert("تعذر إنشاء رمز الإشعارات. جرّب مرة أخرى.");
                }
                onMessage(messaging, (payload) => {
                    const n = payload && payload.notification ? payload.notification : {};
                    if(n.title) new Notification(n.title, { body: n.body || "", icon: "/icons/icon-192.png" });
                });
            }catch(err){
                console.error("push setup failed:", err);
                alert("تعذر تشغيل الإشعارات: " + (err.message || err));
            }
        };
    }
})();
