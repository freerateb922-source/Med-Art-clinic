export const titles: Record<string, string> = {
  all: "Comprehensive report|التقرير الشامل",
  summary: "Summary|الملخص",
  patients: "Patient directory|دليل المرضى",
  newPatients: "New patients|المرضى الجدد",
  returning: "Returning visits|زيارات متكررة",
  appointments: "Appointments|المواعيد",
  attendance: "Attendance|الحضور",
  cancelled: "Cancellations|الإلغاءات",
  absent: "No-shows|الغياب",
  followup: "Follow-ups|المتابعات",
  visits: "Visit history|سجل الزيارات",
  procedures: "Procedures|الإجراءات",
  doctors: "Doctor activity|نشاط الأطباء",
  services: "Service performance|أداء الخدمات",
  invoices: "Invoices|الفواتير",
  payments: "Payments|المدفوعات",
  balances: "Outstanding balances|الأرصدة المستحقة",
  methods: "Payment methods|طرق الدفع",
  revenue: "Revenue|الإيرادات",
};
export const fields: Record<string, string> = {
  patient: "Patient ID|رقم المريض",
  name: "Patient|المريض",
  mobile: "Mobile|الجوال",
  registered: "Registered|تاريخ التسجيل",
  appointment: "Appointment ID|رقم الموعد",
  date: "Scheduled|وقت الموعد",
  doctor: "Doctor|الطبيب",
  service: "Service|الخدمة",
  status: "Status|الحالة",
  type: "Type|النوع",
  visit: "Visit ID|رقم الزيارة",
  checkin: "Checked in|وقت الوصول",
  procedure: "Procedure ID|رقم الإجراء",
  start: "Started|البداية",
  finish: "Finished|النهاية",
  invoice: "Invoice ID|رقم الفاتورة",
  issued: "Issued|تاريخ الإصدار",
  transaction: "Transaction ID|رقم الحركة",
  original: "Original payment|الدفعة الأصلية",
  posted: "Posted|تاريخ الحركة",
  method: "Method|الطريقة",
  employee: "Employee|الموظف",
  count: "Appointments|المواعيد",
  attended: "Attended|حضر",
  complete: "Completed|مكتمل",
  missed: "No-shows|غياب",
  cancel: "Cancelled|ملغى",
  follow: "Follow-ups|متابعات",
  visits: "Visits|الزيارات",
  procedures: "Procedures started|إجراءات بدأت",
  gross: "Agreed|المتفق عليه",
  discount: "Discount|الخصم",
  bookedValue: "Booked value|قيمة الحجوزات",
  billed: "Invoiced|المفوتر",
  received: "Collected|المقبوض",
  refunded: "Refunds|المسترد",
  net: "Net collected|صافي التحصيل",
  outstanding: "Outstanding|المتبقي",
  paid: "Paid to date|المدفوع حتى تاريخه",
  txCount: "Transactions|الحركات",
  period: "Period|الفترة",
  paymentState: "Payment status|حالة الدفع",
};
export const monetary =
  "gross discount bookedValue billed received refunded net outstanding paid".split(
    " ",
  );
export const dates = "date registered checkin start finish issued posted".split(
  " ",
);
export const numeric =
  "count attended complete missed cancel follow visits procedures txCount"
    .split(" ")
    .concat(monetary);
export type Row = Record<string, string | number>;
export type Sheet = { key: string; columns: string[]; rows: Row[] };
export const translate = (s: string, ar: boolean) =>
  s.split("|")[+ar] || s.split("|")[0];
