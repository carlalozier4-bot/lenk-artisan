import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { employeeFileSchema, fullName } from "./employee";
import { safetyItemSchema, type SafetyItem } from "./employee-safety";

/** Création / mise à jour du dossier d'un salarié. Réservé au dirigeant : la politique d'accès de la table l'impose. */
export const saveEmployeeFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => employeeFileSchema.parse(input))
  .handler(async ({ data, context }) => {
    const ssn = data.socialSecurityNumber.replace(/\s/g, "").toUpperCase();
    const values = {
      company_id: data.companyId,
      name: fullName(data.firstName, data.lastName),
      first_name: data.firstName, last_name: data.lastName.toLocaleUpperCase("fr-FR"),
      birth_date: data.birthDate, birth_place: data.birthPlace, nationality: data.nationality,
      social_security_number: ssn || null,
      address: data.address, postal_code: data.postalCode, city: data.city, phone: data.phone, email: data.email,
      job_title: data.jobTitle, qualification: data.qualification, contract_type: data.contractType,
      hire_date: data.hireDate, contract_end_date: data.contractType === "CDD" ? data.contractEndDate : null, trial_end_date: data.trialEndDate,
      weekly_hours: data.weeklyHours, next_medical_visit: data.nextMedicalVisit, trade: data.trade, medical_opinion: data.medicalOpinion, medical_opinion_date: data.medicalOpinion ? data.medicalOpinionDate : null, certifications: data.certifications,
      emergency_contact_name: data.emergencyContactName, emergency_contact_phone: data.emergencyContactPhone,
      pay_mode: data.payMode, pay_rate: data.payRate, employer_rate: data.employerRate,
      employment_status: data.employmentStatus,
      worker_status: data.workerStatus, own_vehicle: data.ownVehicle, vehicle_cv: data.ownVehicle ? data.vehicleCv : null,
      vehicle_electric: data.ownVehicle ? data.vehicleElectric : false, micro_siret: data.workerStatus === "independant" ? data.microSiret : "",
      departure_date: data.employmentStatus === "parti" ? data.departureDate : null,
      departure_reason: data.employmentStatus === "parti" ? data.departureReason : "",
      notes: data.notes,
    };
    // Les types générés de la base ne connaissent pas encore les nouvelles colonnes.
    const db = context.supabase as unknown as SupabaseClient;
    const result = data.id
      ? await db.from("employees").update(values).eq("company_id", data.companyId).eq("id", data.id).select().single()
      : await db.from("employees").insert(values).select().single();
    if (result.error) throw new Error("Dossier non enregistré : " + result.error.message);
    return result.data;
  });

const scope = z.object({ companyId: z.string().uuid() });
/** Suivi sécurité de tous les salariés (réservé au dirigeant par la politique d'accès). */
export const listSafetyItems = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scope.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("employee_safety_items").select("*").eq("company_id", data.companyId).order("created_at", { ascending: true });
    if (r.error) throw new Error("Suivi sécurité inaccessible : " + r.error.message);
    return (r.data ?? []) as SafetyItem[];
  });
export const saveSafetyItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => safetyItemSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const values = {
      company_id: data.companyId, employee_id: data.employeeId,
      habilitation_title: data.habilitationTitle, habilitation_expires_on: data.habilitationTitle ? data.habilitationExpiresOn : null,
      epi_name: data.epiName, ce_standard: data.epiName ? data.ceStandard : "", epi_assigned_on: data.epiName ? data.epiAssignedOn : null,
      epi_last_check_on: data.epiName ? data.epiLastCheckOn : null, epi_next_check_on: data.epiName ? data.epiNextCheckOn : null,
      notes: data.notes,
    };
    // Une signature faite par le salarié lui-même ne se touche pas ici : la base la protège et la retire seule si la ligne change.
    let signature: Record<string, unknown> = { signed_on: data.signedOn, signed_via: data.signedOn ? "papier" : "", signed_at: null };
    if (data.id) {
      const cur = await db.from("employee_safety_items").select("signed_via").eq("company_id", data.companyId).eq("id", data.id).maybeSingle();
      if ((cur.data as { signed_via?: string } | null)?.signed_via === "espace") signature = {};
    }
    const full = { ...values, ...signature };
    const r = data.id
      ? await db.from("employee_safety_items").update(full).eq("company_id", data.companyId).eq("id", data.id).select().single()
      : await db.from("employee_safety_items").insert(full).select().single();
    if (r.error) throw new Error("Ligne non enregistrée : " + r.error.message);
    return r.data;
  });
export const removeSafetyItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scope.extend({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("employee_safety_items").delete().eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Suppression impossible : " + r.error.message);
  });
