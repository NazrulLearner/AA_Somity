// supabase/functions/create-member-account/index.ts
//
// Secure member-account creation (Supabase Edge Function, Deno).
//
// Why this exists: creating a login for another member needs the
// service_role key, which must NEVER be in the browser/repo. This
// function runs server-side, verifies the caller is an active
// admin/super_admin, and only then creates the account. Once this is
// deployed and tested, public signup can be turned OFF in the
// Supabase Dashboard (Authentication -> Sign In / Providers -> Email
// -> "Allow new users to sign up" OFF) so outsiders cannot create
// accounts through the public API at all.
//
// Secrets (set in Dashboard -> Edge Functions -> Secrets, or
// `supabase secrets set ...`): SUPABASE_SERVICE_ROLE_KEY.
// SUPABASE_URL and SUPABASE_ANON_KEY are provided automatically by
// the Edge Runtime. Never commit the service_role key anywhere.

import { createClient } from "jsr:@supabase/supabase-js@2";

const ASSIGNABLE_ROLES = [
  "super_admin",
  "admin",
  "cashier",
  "manager",
  "accountant",
  "collector",
  "member",
] as const;
type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function fail(
  status: number,
  code: string,
  messageBn: string,
  messageEn: string,
): Response {
  return json({ ok: false, code, message_bn: messageBn, message: messageEn }, status);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return fail(405, "method_not_allowed", "এই পদ্ধতি চলবে না।", "Method not allowed.");
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    // Misconfiguration: do not leak which secret is missing.
    return fail(
      500,
      "server_misconfigured",
      "সার্ভার সেটআপ সম্পূর্ণ হয়নি। Edge Function-এর secret যাচাই করুন।",
      "Server is not configured.",
    );
  }

  // 1) Verify caller JWT (must be a real logged-in user).
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return fail(401, "unauthorized", "আগে লগইন করুন।", "Missing authorization.");
  }
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } =
    await callerClient.auth.getUser();
  const caller = callerData?.user;
  if (callerError || !caller) {
    return fail(401, "unauthorized", "লগইন যাচাই হয়নি। আবার লগইন করুন।", "Invalid session.");
  }

  // Service-role client: server-side only, bypasses RLS. Every check
  // below is therefore enforced here, in code.
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 2) Caller must be an active admin/super_admin (users.role is truth).
  const { data: callerRow, error: callerRowError } = await admin
    .from("users")
    .select("role, is_active")
    .eq("id", caller.id)
    .maybeSingle();
  if (callerRowError) {
    return fail(500, "server_error", "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।", "Server error.");
  }
  if (
    !callerRow?.is_active ||
    !["admin", "super_admin"].includes(callerRow.role)
  ) {
    return fail(
      403,
      "forbidden",
      "শুধু অ্যাডমিন/সুপার অ্যাডমিন অ্যাকাউন্ট তৈরি করতে পারবেন।",
      "Only admin/super_admin can create accounts.",
    );
  }

  // 3) Validate input.
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid_body", "তথ্য ঠিকভাবে আসেনি।", "Invalid request body.");
  }
  // 3a) Admin password reset (member forgot password -> admin sets a
  //     new temporary one; there is NO forgot-password email flow).
  //     Caller already verified admin/super_admin above.
  if (body.action === "reset_password") {
    const targetUserId =
      typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
    const newPassword =
      typeof body.newPassword === "string" ? body.newPassword : "";
    if (!UUID_RE.test(targetUserId)) {
      return fail(400, "invalid_user", "সদস্য নির্বাচন ঠিক হয়নি।", "Invalid user.");
    }
    if (newPassword.length < 8) {
      return fail(
        400,
        "weak_password",
        "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।",
        "Password must be at least 8 characters.",
      );
    }
    const { data: targetRow, error: targetError } = await admin
      .from("users")
      .select("role, is_active")
      .eq("id", targetUserId)
      .maybeSingle();
    if (targetError) {
      return fail(500, "server_error", "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।", "Server error.");
    }
    if (!targetRow) {
      return fail(404, "user_not_found", "এই অ্যাকাউন্ট খুঁজে পাওয়া যায়নি।", "User not found.");
    }
    if (targetRow.role === "super_admin" && callerRow.role !== "super_admin") {
      return fail(
        403,
        "super_admin_only",
        "সুপার অ্যাডমিনের পাসওয়ার্ড শুধু সুপার অ্যাডমিনই বদলাতে পারবেন।",
        "Only a super_admin can reset a super_admin password.",
      );
    }
    const { error: updateError } = await admin.auth.admin.updateUserById(
      targetUserId,
      { password: newPassword },
    );
    if (updateError) {
      return fail(
        500,
        "reset_failed",
        "পাসওয়ার্ড বদলাতে সমস্যা। আবার চেষ্টা করুন।",
        "Could not reset password.",
      );
    }
    return json({ ok: true, action: "reset_password", targetUserId });
  }

  const memberId = typeof body.memberId === "string" ? body.memberId.trim() : "";
  const email = typeof body.email === "string"
    ? body.email.trim().toLowerCase()
    : "";
  const password = typeof body.password === "string" ? body.password : "";
  const role = body.role as AssignableRole;

  if (!UUID_RE.test(memberId)) {
    return fail(400, "invalid_member", "সদস্য নির্বাচন ঠিক হয়নি।", "Invalid member.");
  }
  if (!EMAIL_RE.test(email)) {
    return fail(400, "invalid_email", "সঠিক ইমেল ঠিকানা দিন।", "Invalid email.");
  }
  if (password.length < 8) {
    return fail(
      400,
      "weak_password",
      "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।",
      "Password must be at least 8 characters.",
    );
  }
  if (!ASSIGNABLE_ROLES.includes(role)) {
    return fail(400, "invalid_role", "ভূমিকা ঠিক হয়নি।", "Invalid role.");
  }
  if (role === "super_admin" && callerRow.role !== "super_admin") {
    return fail(
      403,
      "super_admin_only",
      "সুপার অ্যাডমিন ভূমিকা শুধু সুপার অ্যাডমিনই দিতে পারবেন।",
      "Only a super_admin can grant super_admin.",
    );
  }

  // 4) Member must exist, be active, and have no login account yet.
  const { data: member, error: memberError } = await admin
    .from("members")
    .select("id, name, email, user_id, status")
    .eq("id", memberId)
    .maybeSingle();
  if (memberError) {
    return fail(500, "server_error", "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।", "Server error.");
  }
  if (!member) {
    return fail(404, "member_not_found", "সদস্য খুঁজে পাওয়া যায়নি।", "Member not found.");
  }
  if (member.status !== "active") {
    return fail(
      409,
      "member_not_active",
      "এই সদস্য সক্রিয় (active) নন, তাই অ্যাকাউন্ট তৈরি করা যাবে না।",
      "Member is not active.",
    );
  }
  if (member.user_id) {
    return fail(
      409,
      "member_has_account",
      "এই সদস্যের আগেই লগইন অ্যাকাউন্ট আছে।",
      "Member already has a login account.",
    );
  }

  // 5) Email must be unique (public.users check; Auth enforces it too).
  const { data: existingUser } = await admin
    .from("users")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existingUser) {
    return fail(
      409,
      "email_taken",
      "এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে। অন্য ইমেল দিন।",
      "Email already registered.",
    );
  }

  // 6) Create the auth user. email_confirm: true = no confirmation
  //    email is sent (free-tier quota / 429 avoided); the member logs
  //    in with the admin-set temporary password and changes it.
  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: member.name ?? "" },
    });
  if (createError || !created?.user) {
    const msg = createError?.message ?? "";
    if (/already|registered|exists/i.test(msg)) {
      return fail(
        409,
        "email_taken",
        "এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে। অন্য ইমেল দিন।",
        "Email already registered.",
      );
    }
    return fail(
      500,
      "create_failed",
      "অ্যাকাউন্ট তৈরি করতে সমস্যা। আবার চেষ্টা করুন।",
      "Could not create account.",
    );
  }
  const uid = created.user.id;

  // Rollback helper: never leave a half-created account behind.
  const rollback = async () => {
    await admin.auth.admin.deleteUser(uid).catch(() => undefined);
  };

  // 7) public.users row with the chosen role. The handle_new_user()
  //    trigger already inserted it as 'member'; upsert sets the real
  //    role here, server-side, after the admin check above.
  const { error: userError } = await admin
    .from("users")
    .upsert(
      { id: uid, email, role, is_active: true, updated_at: new Date().toISOString() },
      { onConflict: "id" },
    );
  if (userError) {
    await rollback();
    return fail(
      500,
      "create_failed",
      "অ্যাকাউন্ট তৈরি করতে সমস্যা। আবার চেষ্টা করুন।",
      "Could not create account.",
    );
  }

  // 8) Link member -> login account, only if still unlinked (guards
  //    against two admins creating accounts at the same moment).
  const { data: linked, error: linkError } = await admin
    .from("members")
    .update({
      user_id: uid,
      email: member.email || email,
      intended_role: role,
      updated_at: new Date().toISOString(),
    })
    .eq("id", memberId)
    .is("user_id", null)
    .select("id")
    .maybeSingle();
  if (linkError || !linked) {
    await rollback();
    return fail(
      409,
      "member_has_account",
      "এই সদস্যের আগেই লগইন অ্যাকাউন্ট আছে। পেজটি রিফ্রেশ করুন।",
      "Member already has a login account.",
    );
  }

  return json({ ok: true, userId: uid, email, role, memberId });
});
