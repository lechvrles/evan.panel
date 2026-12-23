import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { findMentionedEmployees } from "@/lib/mentions";

let employeesPromise = null;

export function loadMentionEmployees({ force = false } = {}) {
  if (force) employeesPromise = null;
  if (!employeesPromise) {
    employeesPromise = supabase
      .from("employees")
      .select("id, full_name, username, position, status")
      .neq("status", "inactive")
      .order("full_name", { ascending: true })
      .then(({ data, error }) => {
        if (error) {
          console.error("بارگذاری کارکنان برای منشن ناموفق بود:", error.message);
          employeesPromise = null;
          return [];
        }
        return (data || [])
          .map((employee) => ({
            ...employee,
            full_name: (employee.full_name || "").trim(),
            username: (employee.username || "").trim(),
          }))
          .filter((employee) => employee.id && (employee.full_name || employee.username));
      })
      .catch((err) => {
        console.error("بارگذاری کارکنان برای منشن ناموفق بود:", err?.message || err);
        employeesPromise = null;
        return [];
      });
  }
  return employeesPromise;
}

export function useMentionEmployees() {
  const [employees, setEmployees] = useState([]);

  useEffect(() => {
    let active = true;
    loadMentionEmployees().then((list) => {
      if (active) setEmployees(list);
    });
    return () => {
      active = false;
    };
  }, []);

  return employees;
}

export async function notifyTaggedEmployees({
  text,
  employees,
  actor,
  excludeIds = [],
  buildMessage,
}) {
  if (!text || !String(text).includes("@")) return 0;
  const list = employees?.length ? employees : await loadMentionEmployees();
  const excluded = new Set(excludeIds.filter(Boolean));
  const targets = findMentionedEmployees(text, list).filter(
    (employee) => employee.id && employee.id !== actor?.id && !excluded.has(employee.id)
  );
  if (!targets.length) return 0;

  const rows = targets.map((employee) => ({
    employee_id: employee.id,
    message: buildMessage(employee),
  }));
  const { error } = await supabase.from("notifications").insert(rows);
  if (error) {
    console.error("ثبت اعلان منشن ناموفق بود:", error.message);
    return 0;
  }
  return rows.length;
}
