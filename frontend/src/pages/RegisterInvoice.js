import { useEffect, useRef } from "react";
import { BASE_URL } from "../constant";
import { getToken } from "../api/client";
import { useApp } from "../context/AppContext";
import "../modules/registerInvoice/register-invoice.css";
import "../modules/registerInvoice/register-invoice";

// Register invoice (service order). The screen is the same two files in every TrustLab application;
// the invoices are kept in AIMS (backend/src/routes/registerInvoice.js).
export default function RegisterInvoice() {
  const box = useRef(null);
  const { perms } = useApp();
  const { canSeeInvoices: see, canRegisterInvoice: add, canDeleteInvoice: del } = perms;

  useEffect(() => {
    if (!see) return undefined;
    const screen = window.RegisterInvoice.mount(box.current, {
      base: `${BASE_URL}/register-invoice`,
      app: "Trust Prism",
      canSubmit: add,
      canDelete: del,
      headers: () => ({ Authorization: `Bearer ${getToken()}` }),
    });
    return () => screen.destroy();
  }, [see, add, del]);

  if (!see) return <div className="empty"><b>Restricted</b>This module is for TrustLab staff only.</div>;
  return <div ref={box} />;
}
