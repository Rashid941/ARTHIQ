import React, { forwardRef } from "react";
import Svg, { Image as SvgImage, Line, Rect, Text as SvgText } from "react-native-svg";
import { formatInvoiceMoney, parseInvoiceTimestamp, type InvoiceDocumentData } from "../../services/invoices/invoiceDocument";

const WIDTH = 1080;
const ITEM_HEIGHT = 118;

export function getInvoiceShareImageHeight(invoice: InvoiceDocumentData): number {
  const componentRows = invoice.gst_breakdown_status === "complete" && invoice.gst_component_totals ? 3 : 0;
  const summaryRows = 4 + componentRows + 3;
  return 600 + invoice.items.length * ITEM_HEIGHT + summaryRows * 36 + 170 + (invoice.business_snapshot?.upi_qr_data_uri ? 200 : 0);
}

function dateLabel(invoice: InvoiceDocumentData): string {
  const value = invoice.invoice_issued_at ?? invoice.created_at;
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(parseInvoiceTimestamp(value));
}

export const InvoiceShareImage = forwardRef<Svg, { invoice: InvoiceDocumentData }>(function InvoiceShareImage({ invoice }, ref) {
  const height = getInvoiceShareImageHeight(invoice);
  const business = invoice.business_snapshot ?? {};
  const customer = invoice.customer_snapshot ?? {};
  const synthetic = invoice.is_test_data === true;
  const status = invoice.payment_status === "paid" ? "PAID" : invoice.payment_status === "partially_paid" ? "PARTIALLY PAID" : "UNPAID";
  const rows = [
    ["Subtotal", invoice.subtotal],
    ["Discount", invoice.total_discount],
    ["Taxable amount", invoice.taxable_value],
    ["Total GST", invoice.tax_amount],
    ...(invoice.gst_breakdown_status === "complete" && invoice.gst_component_totals
      ? [["CGST", invoice.gst_component_totals.cgst_amount] as [string, number], ["SGST", invoice.gst_component_totals.sgst_amount], ["IGST", invoice.gst_component_totals.igst_amount]]
      : []),
    ["Invoice total", invoice.total_amount],
    ["Received", invoice.amount_paid],
    ["Balance due", invoice.balance_due],
  ] as Array<[string, number]>;
  const itemTop = 600;
  const summaryTop = itemTop + invoice.items.length * ITEM_HEIGHT + 28;
  const qr = business.upi_qr_data_uri;

  return (
    <Svg ref={ref} width={WIDTH} height={height} viewBox={`0 0 ${WIDTH} ${height}`}>
      <Rect width={WIDTH} height={height} fill="#f2f3f8" />
      <Rect x={36} y={36} width={1008} height={height - 72} rx={28} fill="#ffffff" />
      <SvgText x={80} y={125} fill="#3024cf" fontSize={48} fontWeight="700">ARTHIQ</SvgText>
      <SvgText x={80} y={166} fill="#65708a" fontSize={22}>Business, Made Intelligent.</SvgText>
      <Rect x={820} y={88} width={180} height={54} rx={27} fill={invoice.payment_status === "paid" ? "#def5ea" : "#fff0da"} />
      <SvgText x={910} y={123} fill={invoice.payment_status === "paid" ? "#08744c" : "#965600"} fontSize={19} fontWeight="700" textAnchor="middle">{status}</SvgText>
      <Line x1={80} y1={198} x2={1000} y2={198} stroke="#d7dbea" strokeWidth={2} />
      <SvgText x={80} y={244} fill="#182039" fontSize={28} fontWeight="700">{business.business_name || "Business profile snapshot unavailable"}</SvgText>
      <SvgText x={80} y={280} fill="#65708a" fontSize={19}>{[business.address, business.phone, business.email, business.gstin ? `GSTIN ${business.gstin}` : null].filter(Boolean).join(" · ") || "Business contact details not present in invoice snapshot"}</SvgText>
      <Line x1={80} y1={308} x2={1000} y2={308} stroke="#d7dbea" strokeWidth={2} />
      <SvgText x={80} y={352} fill="#65708a" fontSize={17} fontWeight="700">INVOICE NUMBER</SvgText>
      <SvgText x={80} y={388} fill="#182039" fontSize={25} fontWeight="700">{invoice.invoice_number}</SvgText>
      <SvgText x={600} y={352} fill="#65708a" fontSize={17} fontWeight="700">INVOICE DATE</SvgText>
      <SvgText x={600} y={388} fill="#182039" fontSize={25} fontWeight="700">{dateLabel(invoice)}</SvgText>
      <Line x1={80} y1={416} x2={1000} y2={416} stroke="#d7dbea" strokeWidth={2} />
      <SvgText x={80} y={460} fill="#65708a" fontSize={17} fontWeight="700">BILL TO</SvgText>
      <SvgText x={80} y={496} fill="#182039" fontSize={25} fontWeight="700">{customer.name || invoice.customer_name || "Walk-in customer"}</SvgText>
      <SvgText x={80} y={528} fill="#65708a" fontSize={19}>{[customer.phone, customer.address].filter(Boolean).join(" · ")}</SvgText>
      <Rect x={80} y={itemTop - 36} width={920} height={48} fill="#f0f2ff" />
      <SvgText x={98} y={itemTop - 4} fill="#29305b" fontSize={16} fontWeight="700">ITEM / TAX DETAILS</SvgText>
      <SvgText x={744} y={itemTop - 4} fill="#29305b" fontSize={16} fontWeight="700" textAnchor="end">QTY</SvgText>
      <SvgText x={980} y={itemTop - 4} fill="#29305b" fontSize={16} fontWeight="700" textAnchor="end">TOTAL</SvgText>
      {invoice.items.map((item, index) => {
        const y = itemTop + index * ITEM_HEIGHT + 32;
        const components = item.gst_components;
        const componentLabel = invoice.gst_breakdown_status === "complete" && components
          ? components.tax_type === "igst" ? `IGST ${components.igst_rate}% · ${formatInvoiceMoney(components.igst_amount)}`
            : components.tax_type === "cgst_sgst" ? `CGST ${components.cgst_rate}% · ${formatInvoiceMoney(components.cgst_amount)}  |  SGST ${components.sgst_rate}% · ${formatInvoiceMoney(components.sgst_amount)}` : "Zero tax"
          : item.tax_rate > 0 ? "GST component split unavailable" : "No GST";
        return <React.Fragment key={`${item.product_name}-${index}`}>
          <SvgText x={98} y={y} fill="#182039" fontSize={22} fontWeight="700">{item.product_name.slice(0, 46)}</SvgText>
          <SvgText x={744} y={y} fill="#182039" fontSize={20} textAnchor="end">{item.quantity} {item.unit}</SvgText>
          <SvgText x={980} y={y} fill="#182039" fontSize={21} fontWeight="700" textAnchor="end">{formatInvoiceMoney(item.total_amount)}</SvgText>
          <SvgText x={98} y={y + 30} fill="#65708a" fontSize={16}>Rate {formatInvoiceMoney(item.unit_price)} · Discount {formatInvoiceMoney(item.discount_amount)} · Taxable {formatInvoiceMoney(item.taxable_value)} · GST {item.tax_rate}%</SvgText>
          <SvgText x={98} y={y + 58} fill="#65708a" fontSize={16}>{componentLabel}</SvgText>
          <Line x1={80} y1={y + 80} x2={1000} y2={y + 80} stroke="#e3e6ef" strokeWidth={1.5} />
        </React.Fragment>;
      })}
      {rows.map(([label, amount], index) => {
        const y = summaryTop + index * 36;
        const strong = label === "Invoice total" || label === "Balance due";
        return <React.Fragment key={label}>
          {label === "Invoice total" ? <Line x1={500} y1={y - 28} x2={1000} y2={y - 28} stroke="#cbd2e5" strokeWidth={2} /> : null}
          {label === "Balance due" ? <Rect x={500} y={y - 27} width={500} height={48} rx={10} fill="#eef0ff" /> : null}
          <SvgText x={label === "Balance due" ? 518 : 520} y={y + 4} fill={label === "Balance due" ? "#252c52" : strong ? "#182039" : "#5c657b"} fontSize={strong ? 21 : 18} fontWeight={strong ? "700" : "400"}>{label}</SvgText>
          <SvgText x={980} y={y + 4} fill={label === "Balance due" ? "#3024cf" : "#182039"} fontSize={strong ? 22 : 18} fontWeight={strong ? "700" : "600"} textAnchor="end">{formatInvoiceMoney(amount)}</SvgText>
        </React.Fragment>;
      })}
      {qr ? <>
        <SvgText x={80} y={height - 208} fill="#3024cf" fontSize={21} fontWeight="700">PAYMENT QR</SvgText>
        <SvgImage href={qr} x={80} y={height - 190} width={112} height={112} />
        <SvgText x={218} y={height - 145} fill="#182039" fontSize={18}>{business.upi_payee_name || ""}{business.upi_id ? ` · ${business.upi_id}` : ""}</SvgText>
      </> : null}
      {synthetic ? <SvgText x={80} y={height - 70} fill="#775500" fontSize={15}>Synthetic development invoice · Not a genuine customer transaction</SvgText> : null}
      <SvgText x={1000} y={height - 28} fill="#65708a" fontSize={16} textAnchor="end">Thank you for your business.</SvgText>
    </Svg>
  );
});
