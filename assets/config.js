/* إعدادات المنصة العامة (لا يوجد هنا أي مفتاح سري).
   fcmVapidKey: مفتاح الويب العام للإشعارات من Firebase Console
   → Project settings → Cloud Messaging → Web Push certificates → Key pair.
   سيبه فاضي دلوقتي: زر الإشعارات هيقول للطالب إن الإشعارات لسه مش مفعّلة من الإدارة. */
window.CV_CONFIG = {
  fcmVapidKey: "",
  appVersion: "2026.12.15.1",
  /* إيميل حساب الأدمن (نفس الإيميل اللي هتعمله في Firebase Authentication).
     أي إيميل هنا بيبقى أدمن. سيب القايمة فاضية لو مش عايز تعتمد على الإيميل
     واعتمد على مجموعة admins في Firestore بدل منه. */
  adminEmails: ["admin@codeverseacademy.com"]
};
