/* ==========================================================================
   SHIFT MASTER — Supabase Client & Realtime Bridge
   Project: shift-master (zxhgqagrtklmxcdvpwnr)
   ========================================================================== */

(function (global) {
  const SUPABASE_URL = "https://zxhgqagrtklmxcdvpwnr.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_LXMfLwl6OxF2HiejpjoUQg_24hZuvrk";

  let client = null;
  let realtimeChannel = null;

  function getClient() {
    if (client) return client;
    if (global.supabase && typeof global.supabase.createClient === "function") {
      client = global.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        realtime: { params: { eventsPerSecond: 10 } }
      });
    }
    return client;
  }

  function isAvailable() {
    return Boolean(getClient());
  }

  async function fetchInitialData() {
    const sb = getClient();
    if (!sb) throw new Error("Supabase JS client not loaded");

    const [
      settingsRes,
      employeesRes,
      schedulesRes,
      uploadsRes,
      logsRes,
      notifsRes
    ] = await Promise.all([
      sb.from("plant_settings").select("*").eq("id", 1).maybeSingle(),
      sb.from("employees").select("*").order("sl_no", { ascending: true }),
      sb.from("shift_schedules").select("employee_id, shift_date, shift_code"),
      sb.from("schedule_uploads").select("*").order("uploaded_at", { ascending: false }).limit(25),
      sb.from("shift_change_logs").select("*").order("created_at", { ascending: false }).limit(30),
      sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(40)
    ]);

    if (employeesRes.error) throw employeesRes.error;
    if (schedulesRes.error) throw schedulesRes.error;

    return {
      settings: settingsRes.data || null,
      employees: employeesRes.data || [],
      schedules: schedulesRes.data || [],
      uploads: uploadsRes.data || [],
      shiftChangeLogs: logsRes.data || [],
      notifications: notifsRes.data || []
    };
  }

  async function fetchBackupById(backupId) {
    const sb = getClient();
    if (!sb) throw new Error("Supabase client unavailable");
    const { data, error } = await sb
      .from("schedule_backups")
      .select("*")
      .eq("id", backupId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function verifyAdminPasscode(passcode) {
    const sb = getClient();
    if (!sb) return passcode === "1234";
    const { data, error } = await sb.rpc("admin_verify_passcode", {
      p_passcode: passcode
    });
    if (error) throw error;
    return Boolean(data);
  }

  async function updateAdminPasscode(oldPasscode, newPasscode) {
    const sb = getClient();
    if (!sb) return;
    const { error } = await sb.rpc("admin_update_passcode", {
      p_old_passcode: oldPasscode,
      p_new_passcode: newPasscode
    });
    if (error) throw error;
  }

  async function publishMonthlySchedule({
    targetYear,
    targetMonth,
    fileName,
    sourceType,
    uploadedBy,
    leaveMeaning,
    records,
    adminPasscode
  }) {
    const sb = getClient();
    if (!sb) throw new Error("Supabase client unavailable");
    const { data, error } = await sb.rpc("publish_monthly_schedule", {
      p_target_year: targetYear,
      p_target_month: targetMonth,
      p_file_name: fileName,
      p_source_type: sourceType,
      p_uploaded_by: uploadedBy,
      p_leave_meaning: leaveMeaning,
      p_records: records,
      p_admin_passcode: adminPasscode
    });
    if (error) throw error;
    return data;
  }

  async function updateSingleShift({
    employeeId,
    shiftDate,
    newShift,
    reason,
    updatedBy,
    adminPasscode
  }) {
    const sb = getClient();
    if (!sb) throw new Error("Supabase client unavailable");
    const { data, error } = await sb.rpc("admin_update_single_shift", {
      p_employee_id: employeeId,
      p_shift_date: shiftDate,
      p_new_shift: newShift,
      p_reason: reason,
      p_updated_by: updatedBy,
      p_admin_passcode: adminPasscode
    });
    if (error) throw error;
    return data;
  }

  async function upsertEmployee(emp, adminPasscode) {
    const sb = getClient();
    if (!sb) throw new Error("Supabase client unavailable");
    const { data, error } = await sb.rpc("admin_upsert_employee", {
      p_employee_id: emp.id,
      p_name: emp.name,
      p_designation: emp.designation,
      p_phone: emp.phone,
      p_department: emp.department,
      p_status: emp.status,
      p_unit: emp.unit,
      p_email: emp.email,
      p_track: emp.track,
      p_sl_no: emp.sl || 1,
      p_admin_passcode: adminPasscode
    });
    if (error) throw error;
    return data;
  }

  async function updatePlantSettings({
    plantName,
    plantCode,
    plantLocation,
    shiftTimings,
    leaveMeaning,
    adminPrefs,
    adminPasscode
  }) {
    const sb = getClient();
    if (!sb) throw new Error("Supabase client unavailable");
    const { data, error } = await sb.rpc("admin_update_plant_settings", {
      p_plant_name: plantName,
      p_plant_code: plantCode,
      p_plant_location: plantLocation,
      p_shift_timings: shiftTimings,
      p_leave_meaning: leaveMeaning,
      p_admin_prefs: adminPrefs,
      p_admin_passcode: adminPasscode
    });
    if (error) throw error;
    return data;
  }

  async function markNotificationRead(notificationId = null) {
    const sb = getClient();
    if (!sb) return;
    const { error } = await sb.rpc("mark_notification_read", {
      p_notification_id: notificationId
    });
    if (error) throw error;
  }

  function subscribeRealtime(onTableChange, onStatusChange) {
    const sb = getClient();
    if (!sb) return null;

    if (realtimeChannel) {
      sb.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }

    realtimeChannel = sb
      .channel("shift-master-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shift_schedules" },
        (payload) => onTableChange("shift_schedules", payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "employees" },
        (payload) => onTableChange("employees", payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "schedule_uploads" },
        (payload) => onTableChange("schedule_uploads", payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        (payload) => onTableChange("notifications", payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shift_change_logs" },
        (payload) => onTableChange("shift_change_logs", payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "plant_settings" },
        (payload) => onTableChange("plant_settings", payload)
      )
      .subscribe((status) => {
        if (typeof onStatusChange === "function") onStatusChange(status);
      });

    return realtimeChannel;
  }

  global.SHIFT_SUPABASE = {
    SUPABASE_URL,
    isAvailable,
    fetchInitialData,
    fetchBackupById,
    verifyAdminPasscode,
    updateAdminPasscode,
    publishMonthlySchedule,
    updateSingleShift,
    upsertEmployee,
    updatePlantSettings,
    markNotificationRead,
    subscribeRealtime
  };
})(window);
