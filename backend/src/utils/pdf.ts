import PDFDocument from 'pdfkit';
import type { Response } from 'express';

const COLORS = {
  deep: '#12352D',
  green: '#16A36A',
  text: '#202B35',
  muted: '#5B6B66',
  line: '#DDE6E1',
  bg: '#F4F7F5',
  amber: '#B45309',
  red: '#B91C1C',
};

function money(value: number): string {
  return `INR ${Number(value ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function fmtDay(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

function drawHeader(doc: PDFKit.PDFDocument, title: string, subtitle: string): void {
  doc.rect(0, 0, 595, 100).fill(COLORS.deep);
  doc.rect(0, 96, 595, 4).fill(COLORS.green);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(18).text('EV Care & Charge', 48, 28);
  doc.fillColor('#A7E8CC').font('Helvetica').fontSize(9).text('SMART EV BATTERY SERVICE PLATFORM', 48, 52);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(16).text(title, 300, 30, { width: 247, align: 'right' });
  doc.fillColor('#C9DAD5').font('Helvetica').fontSize(8.5).text(subtitle, 300, 52, { width: 247, align: 'right' });
  doc.fillColor(COLORS.text);
}

function sectionTitle(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.fillColor(COLORS.green).font('Helvetica-Bold').fontSize(9).text(text.toUpperCase(), 48, y, { characterSpacing: 0.8 });
  doc.moveTo(48, y + 15).lineTo(547, y + 15).lineWidth(0.7).strokeColor(COLORS.line).stroke();
  return y + 24;
}

function ensureSpace(doc: PDFKit.PDFDocument, y: number, needed: number): number {
  if (y + needed > 770) {
    doc.addPage();
    return 56;
  }
  return y;
}

function statBox(doc: PDFKit.PDFDocument, x: number, y: number, w: number, label: string, value: string, sub?: string, accent?: string): void {
  doc.roundedRect(x, y, w, 54, 7).fillAndStroke(COLORS.bg, COLORS.line);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5).text(label.toUpperCase(), x + 10, y + 9, { width: w - 20, characterSpacing: 0.4 });
  doc.fillColor(accent ?? COLORS.text).font('Helvetica-Bold').fontSize(15).text(value, x + 10, y + 22, { width: w - 20 });
  if (sub) doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7).text(sub, x + 10, y + 42, { width: w - 20, lineBreak: false, ellipsis: true });
}

function footer(doc: PDFKit.PDFDocument, note: string): void {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5).text(note, 48, 790, { width: 430, lineBreak: false, ellipsis: true });
    doc.text(`Page ${i + 1} of ${range.count}`, 480, 790, { width: 67, align: 'right', lineBreak: false });
  }
}

export interface BatteryReportPdfData {
  report: Record<string, any>;
  vehicle: Record<string, any>;
  battery: Record<string, any>;
  reading: Record<string, any> | null;
  prediction: Record<string, any> | null;
  readings: Array<Record<string, any>>;
  verifierName?: string | null;
}

export function streamBatteryReportPdf(res: Response, data: BatteryReportPdfData): void {
  const { report, vehicle, battery, reading, prediction, readings } = data;
  const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
  doc.pipe(res);

  drawHeader(doc, 'Battery Health Report', `Report ID ${String(report.id).slice(0, 8).toUpperCase()}  •  Generated ${fmtDay(report.created_at)}`);
  let y = 124;

  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('PREPARED FOR', 48, y);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(12).text(vehicle.owner_name ?? 'EV Owner', 48, y + 12);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text(vehicle.owner_email ?? '', 48, y + 28);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('REPORT STATUS', 360, y);
  const status = data.verifierName ? `Technician verified${report.verified_at ? ` • ${fmtDay(report.verified_at)}` : ''}` : 'AI-assisted • Not field verified';
  doc.fillColor(data.verifierName ? COLORS.green : COLORS.amber).font('Helvetica-Bold').fontSize(10).text(status, 360, y + 12, { width: 187 });
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text(`Source: ${String(report.source ?? '—').replace('_', ' ')}`, 360, y + 28);
  y += 56;

  y = sectionTitle(doc, 'Vehicle & battery', y);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(10).text(`${vehicle.brand} ${vehicle.model}`, 48, y);
  doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted).text(`${vehicle.registration_number}  •  ${String(vehicle.category).replace('_', ' ')}`, 48, y + 15);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(10).text(battery.serial_number ? `Battery ${battery.serial_number}` : 'Battery serial not recorded', 300, y);
  const specs = [
    battery.manufacturer ? `Manufacturer: ${battery.manufacturer}` : null,
    battery.chemistry ? `Chemistry: ${battery.chemistry}` : null,
    battery.capacity_kwh != null ? `Capacity: ${battery.capacity_kwh} kWh` : null,
    battery.nominal_voltage != null ? `Nominal voltage: ${battery.nominal_voltage} V` : null,
    battery.bms_type ? `BMS: ${battery.bms_type}` : null,
  ]
    .filter(Boolean)
    .join('  •  ');
  doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted).text(specs || 'Technical battery fields not provided.', 300, y + 15, { width: 247 });
  y += 42;

  y = sectionTitle(doc, 'Health snapshot', y);
  const boxW = 120;
  const gap = 12;
  statBox(doc, 48, y, boxW, 'Measured SOH', reading?.soh != null ? `${reading.soh}%` : 'Not reported', reading?.soh != null ? 'Provided reading' : 'No BMS SOH value', reading?.soh != null && reading.soh < 80 ? COLORS.red : COLORS.deep);
  statBox(doc, 48 + (boxW + gap), y, boxW, 'AI-estimated SOH', prediction?.soh_estimate != null ? `${prediction.soh_estimate}%` : '—', prediction ? `Confidence ${Math.round((prediction.soh_confidence ?? 0) * 100)}%` : 'Not analysed', COLORS.green);
  statBox(doc, 48 + 2 * (boxW + gap), y, boxW, 'State of charge', reading?.soc != null ? `${reading.soc}%` : '—', fmtDate(reading?.recorded_at));
  statBox(doc, 48 + 3 * (boxW + gap), y, boxW, 'Risk level', prediction?.risk_level ? String(prediction.risk_level).toUpperCase() : '—', prediction?.recommendation_priority ? `Priority: ${prediction.recommendation_priority}` : 'Awaiting analysis', prediction?.risk_level === 'critical' || prediction?.risk_level === 'high' ? COLORS.red : prediction?.risk_level === 'moderate' ? COLORS.amber : COLORS.green);
  y += 66;
  statBox(doc, 48, y, boxW, 'Temperature', reading?.temperature != null ? `${reading.temperature} °C` : '—', reading?.temperature >= 55 ? 'High-temperature alert' : 'Latest reading');
  statBox(doc, 48 + (boxW + gap), y, boxW, 'Pack voltage', reading?.voltage != null ? `${reading.voltage} V` : '—', reading?.current != null ? `Current ${reading.current} A` : 'Current not recorded');
  statBox(doc, 48 + 2 * (boxW + gap), y, boxW, 'Cycle count', reading?.cycle_count != null ? String(reading.cycle_count) : '—', 'Equivalent full cycles');
  statBox(doc, 48 + 3 * (boxW + gap), y, boxW, 'Anomaly score', prediction?.anomaly_score != null ? Number(prediction.anomaly_score).toFixed(2) : '—', prediction?.is_anomaly ? 'Anomaly detected' : 'No anomaly flagged', prediction?.is_anomaly ? COLORS.red : COLORS.green);
  y += 74;

  y = sectionTitle(doc, 'Diagnosis', y);
  doc.fillColor(COLORS.text).font('Helvetica').fontSize(9.2).text(report.diagnosis ?? 'No diagnosis recorded.', 48, y, { width: 499, lineGap: 3 });
  y = doc.y + 14;

  y = ensureSpace(doc, y, 90);
  y = sectionTitle(doc, 'Degradation & AI outlook', y);
  const outlook = [
    ['Degradation rate', prediction?.degradation_rate_per_100_cycles != null ? `${prediction.degradation_rate_per_100_cycles}% SOH / 100 cycles` : '—'],
    ['Projected SOH after 100 cycles', prediction?.predicted_soh_next_100_cycles != null ? `${prediction.predicted_soh_next_100_cycles}%` : '—'],
    ['Estimated cycles to 80% SOH', prediction?.remaining_cycles_to_80 != null ? `${prediction.remaining_cycles_to_80} cycles` : '—'],
    ['Model version', prediction?.model_version ?? '—'],
  ];
  for (const [label, value] of outlook) {
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5).text(label, 48, y);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8.5).text(String(value), 250, y, { width: 297, align: 'right' });
    doc.moveTo(48, y + 13).lineTo(547, y + 13).lineWidth(0.5).strokeColor(COLORS.line).stroke();
    y += 20;
  }
  y += 6;

  const flags: string[] = Array.isArray(prediction?.flags) ? prediction.flags : [];
  if (flags.length > 0) {
    y = ensureSpace(doc, y, 30 + flags.length * 13);
    y = sectionTitle(doc, 'Observations & flags', y);
    for (const flag of flags) {
      doc.fillColor(COLORS.amber).font('Helvetica-Bold').fontSize(9).text('•', 50, y);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(8.8).text(flag, 62, y, { width: 485, lineGap: 2 });
      y = doc.y + 3;
    }
    y += 8;
  }

  y = ensureSpace(doc, y, 80);
  y = sectionTitle(doc, 'Recommendations', y);
  doc.fillColor(COLORS.text).font('Helvetica').fontSize(9).text(report.recommendations ?? 'No recommendations recorded.', 48, y, { width: 499, lineGap: 3 });
  y = doc.y + 16;

  const trend = readings.slice(-8);
  if (trend.length > 0) {
    y = ensureSpace(doc, y, 46 + trend.length * 17);
    y = sectionTitle(doc, 'Recent readings', y);
    const cols = [48, 150, 200, 245, 305, 360, 420, 485];
    const heads = ['Recorded', 'SOH', 'SOC', 'Temp', 'Voltage', 'Cycles', 'Source'];
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(COLORS.muted);
    heads.forEach((h, i) => doc.text(h, cols[i], y, { width: i === 6 ? 62 : 80 }));
    y += 14;
    doc.moveTo(48, y - 2).lineTo(547, y - 2).lineWidth(0.6).strokeColor(COLORS.line).stroke();
    doc.font('Helvetica').fontSize(7.8);
    for (const r of trend) {
      if (y > 740) {
        doc.addPage();
        y = 56;
      }
      const cells = [
        fmtDay(r.recorded_at),
        r.soh != null ? `${r.soh}%` : '—',
        r.soc != null ? `${r.soc}%` : '—',
        r.temperature != null ? `${r.temperature} °C` : '—',
        r.voltage != null ? `${r.voltage} V` : '—',
        r.cycle_count != null ? String(r.cycle_count) : '—',
        String(r.source ?? '—').replace('_', ' '),
      ];
      doc.fillColor(COLORS.text);
      cells.forEach((c, i) => doc.text(c, cols[i], y, { width: i === 6 ? 62 : 80, lineBreak: false, ellipsis: true }));
      doc.moveTo(48, y + 12).lineTo(547, y + 12).lineWidth(0.4).strokeColor(COLORS.line).stroke();
      y += 17;
    }
    y += 10;
  }

  y = ensureSpace(doc, y, 74);
  doc.roundedRect(48, y, 499, 64, 6).fillAndStroke('#FFF8EC', '#F3D9AE');
  doc.fillColor('#8A4B08').font('Helvetica-Bold').fontSize(8.5).text('IMPORTANT SAFETY & AI DISCLOSURE', 60, y + 10);
  doc.fillColor('#6B3F0A').font('Helvetica').fontSize(8).text('AI estimates are illustrative and are not a certified battery safety inspection. Never open, dismantle or repair a high-voltage battery unless you are a qualified technician. If the battery overheats, swells, smokes or smells burnt, stop charging, keep people away and seek emergency help.', 60, y + 23, { width: 475, lineGap: 2 });

  footer(doc, 'EV Care & Charge • Computer-generated demo report • Not valid for legal or insurance purposes');
  doc.end();
}

export interface InvoicePdfData {
  invoice: Record<string, any>;
  payment: Record<string, any> | null;
  organization: Record<string, any> | null;
  center?: Record<string, any> | null;
  customer: { name: string; email: string; phone?: string | null };
  lineItems?: Array<{ description: string; amount: number }>;
}

export function streamInvoicePdf(res: Response, data: InvoicePdfData): void {
  const { invoice, payment, organization, customer } = data;
  const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
  doc.pipe(res);

  drawHeader(doc, invoice.category === 'CHARGING' ? 'Charging Tax Invoice' : 'Service Tax Invoice', `${invoice.invoice_number}  •  ${fmtDay(invoice.created_at)}`);
  let y = 126;

  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('BILLED TO', 48, y);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(11).text(customer.name, 48, y + 13);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5).text([customer.email, customer.phone].filter(Boolean).join('  •  '), 48, y + 29, { width: 230 });
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('ISSUED BY', 320, y);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(11).text(organization?.name ?? 'EV Care & Charge', 320, y + 13);
  const orgLine = organization
    ? [organization.address, organization.city, organization.state, organization.pincode].filter(Boolean).join(', ')
    : 'Platform services invoice';
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5).text(orgLine || '—', 320, y + 29, { width: 227 });
  if (organization?.gstin) doc.text(`GSTIN: ${organization.gstin}`, 320, y + 48, { width: 227 });
  y += 72;

  const statusColor = invoice.status === 'PAID' ? COLORS.green : invoice.status === 'REFUNDED' ? COLORS.amber : COLORS.red;
  doc.roundedRect(48, y, 499, 42, 6).fillAndStroke(COLORS.bg, COLORS.line);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('INVOICE STATUS', 60, y + 8);
  doc.fillColor(statusColor).font('Helvetica-Bold').fontSize(12).text(String(invoice.status), 60, y + 20);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('CATEGORY', 220, y + 8);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(10).text(invoice.category === 'CHARGING' ? 'EV Charging' : 'Service & Repair', 220, y + 21);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('DUE DATE', 360, y + 8);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(10).text(fmtDay(invoice.due_date), 360, y + 21);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text('INVOICE NO.', 455, y + 8);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8).text(invoice.invoice_number, 455, y + 22, { width: 84, align: 'right' });
  y += 64;

  y = sectionTitle(doc, 'Invoice details', y);
  const items = data.lineItems && data.lineItems.length > 0 ? data.lineItems : [{ description: invoice.description ?? 'EV services', amount: invoice.subtotal }];
  const colX = [48, 455];
  doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(8).text('DESCRIPTION', colX[0], y);
  doc.text('AMOUNT', colX[1], y, { width: 92, align: 'right' });
  y += 16;
  doc.moveTo(48, y - 3).lineTo(547, y - 3).lineWidth(0.7).strokeColor(COLORS.line).stroke();
  for (const item of items) {
    y = ensureSpace(doc, y, 34);
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(9).text(item.description, colX[0], y, { width: 390, lineGap: 2 });
    const afterText = doc.y;
    doc.font('Helvetica-Bold').text(money(item.amount), colX[1], y, { width: 92, align: 'right' });
    y = Math.max(afterText, y + 14) + 10;
    doc.moveTo(48, y - 5).lineTo(547, y - 5).lineWidth(0.4).strokeColor(COLORS.line).stroke();
  }
  y += 8;

  const totalsX = 345;
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9).text('Subtotal', totalsX, y, { width: 100 });
  doc.fillColor(COLORS.text).font('Helvetica').text(money(invoice.subtotal), 445, y, { width: 102, align: 'right' });
  y += 18;
  doc.fillColor(COLORS.muted).text('GST (18% – illustrative)', totalsX, y, { width: 140 });
  doc.fillColor(COLORS.text).text(money(invoice.tax), 445, y, { width: 102, align: 'right' });
  y += 18;
  doc.roundedRect(totalsX, y, 202, 38, 6).fill(COLORS.deep);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9.5).text('TOTAL', totalsX + 12, y + 14);
  doc.fontSize(12).text(money(invoice.total), 445, y + 12, { width: 90, align: 'right' });
  y += 58;

  y = ensureSpace(doc, y, 90);
  y = sectionTitle(doc, 'Payment record', y);
  if (payment) {
    const rows: Array<[string, string]> = [
      ['Payment reference', payment.reference ?? '—'],
      ['Method', payment.method ?? '—'],
      ['Gateway', `${payment.gateway ?? 'SIMULATED'} (demo payment sandbox – no real money moved)`],
      ['Status', payment.status ?? '—'],
      ['Paid at', fmtDate(payment.paid_at)],
    ];
    for (const [label, value] of rows) {
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5).text(label, 48, y);
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8.5).text(value, 190, y, { width: 357 });
      y = doc.y + 6;
    }
  } else {
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9).text('No payment has been recorded for this invoice yet.', 48, y);
    y += 20;
  }

  footer(doc, 'EV Care & Charge • Computer-generated demo invoice • Payment gateway is simulated in this prototype');
  doc.end();
}
