import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import "./App.css";
import sgsLogo from "./assets/brand/sgs-logo.png";
import gbsLogo from "./assets/brand/gbs-logo.jpg";
import datatechLogo from "./assets/brand/datatech-logo.jpg";

const navigation = [
  "Dashboard",
  "Team Planner",
  "My Activities",
  "Leave Balances",
  "Reports",
  "2026 Reference",
  "Administration",
];

const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DEFAULT_PLANNER_YEAR = 2027;
const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ||
  "http://USE-IAP238:8000";
const getCurrentRole = () =>
  localStorage.getItem("rbs-role") || "administrator";

const isDevelopment =
  (
    (import.meta.env.VITE_APP_ENV as string | undefined) ||
    "development"
  ).toLowerCase() === "development";
const getDevIdentity = () =>
  localStorage.getItem("rbs-dev-identity") || "Bacani, Karl Jade";

const roleHeaders = (json = false) => ({
  ...(isDevelopment
    ? {
        "X-Dev-Identity": getDevIdentity(),
        "X-Dev-Role": getCurrentRole(),
      }
    : {}),
  ...(json ? { "Content-Type": "application/json" } : {}),
});

const apiFetch = (
  path: string,
  init?: RequestInit,
) =>
  fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...roleHeaders(Boolean(init?.body)),
      ...(init?.headers || {}),
    },
  });

const activityTypes = [
  ["X", "Vacation Leave"],
  ["P", "Philippine Holiday"],
  ["E", "Emergency Leave"],
  ["H", "Half-Day Leave"],
  ["S", "Sick Leave"],
  ["BL", "Birthday Leave"],
  ["T", "Training"],
  ["I", "Internal Training"],
  ["L", "Affiliate Holiday"],
];

type Employee = {
  id: number;
  name: string;
  team: string;
  role?: string;
  job_title?: string | null;
  active: number;
};
type ActivityRecord = {
  id: number;
  employee_id: number;
  activity_date: string;
  code: string;
  source: string;
};
type OverlapEmployee = {
  employee_id: number;
  employee_name: string;
  codes: string[];
};
type ActivityOverlap = {
  activity_date: string;
  employee_count: number;
  employees: OverlapEmployee[];
};
type ApiHoliday = {
  id: number;
  year: number;
  holiday_date: string;
  name: string;
  kind: string;
  code: string | null;
  is_working_day: number;
  country: string;
  source: string;
  status: string;
};

type PlannerHoliday = {
  name: string;
  kind: string;
  activityCode?: "P";
  isWorkingDay: boolean;
};

const isWeekend = (date: Date) =>
  date.getDay() === 0 || date.getDay() === 6;

const toIsoDate = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

// =====================================================
// DASHBOARD
// =====================================================

function Dashboard() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [leaveSummary, setLeaveSummary] = useState<LeaveCalculation[]>([]);
  const [holidays, setHolidays] = useState<ApiHoliday[]>([]);
  const [overlaps, setOverlaps] = useState<ActivityOverlap[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadDashboard = async () => {
      try {
        const today = new Date();
        const asOfDate =
          today.getFullYear() === DEFAULT_PLANNER_YEAR
            ? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
            : "2027-03-31";

        const paths = [
          "/api/employees",
          `/api/activities?year=${DEFAULT_PLANNER_YEAR}`,
          `/api/leave-summary?year=${DEFAULT_PLANNER_YEAR}&as_of_date=${asOfDate}`,
          `/api/holidays?year=${DEFAULT_PLANNER_YEAR}`,
          `/api/activities/overlaps?year=${DEFAULT_PLANNER_YEAR}&minimum_employees=2`,
        ];
        const responses = await Promise.all(
          paths.map((path) => apiFetch(path)),
        );
        if (responses.some((response) => !response.ok)) {
          throw new Error("One or more dashboard requests failed");
        }
        const [employeeData, activityData, leaveData, holidayData, overlapData] =
          await Promise.all(responses.map((response) => response.json()));

        setEmployees(employeeData as Employee[]);
        setActivities(activityData as ActivityRecord[]);
        setLeaveSummary(leaveData as LeaveCalculation[]);
        setHolidays(holidayData as ApiHoliday[]);
        setOverlaps(overlapData as ActivityOverlap[]);
      } catch (requestError) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load dashboard",
        );
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, []);

  const today = new Date();
  const dashboardDate =
    today.getFullYear() === DEFAULT_PLANNER_YEAR
      ? toIsoDate(today.getFullYear(), today.getMonth(), today.getDate())
      : "2027-03-31";
  const todayActivities = activities.filter(
    (activity) => activity.activity_date === dashboardDate,
  );
  const plannedLeaveToday = todayActivities.filter((activity) =>
    ["X", "H", "S", "E", "BL"].includes(activity.code),
  ).length;
  const trainingToday = todayActivities.filter((activity) =>
    ["T", "I"].includes(activity.code),
  ).length;
  const onHolidayToday = holidays.some(
    (holiday) =>
      holiday.holiday_date === dashboardDate &&
      holiday.code !== null &&
      holiday.is_working_day !== 1,
  );
  const availableToday = Math.max(
    0,
    employees.length - plannedLeaveToday - trainingToday,
  );
  const lowBalanceCount = leaveSummary.filter(
    (calculation) =>
      calculation.remaining_vl < 2.5 ||
      calculation.remaining_sl_el < 2.5,
  ).length;
  const kpis = [
    ["Team members", employees.length, "API employees"],
    ["Available today", availableToday, onHolidayToday ? "Holiday today" : "Estimated availability"],
    ["Planned leave", plannedLeaveToday, "Today"],
    ["Training", trainingToday, "Today"],
  ];

  const totalForAvailability = employees.length || 1;
  const availablePercent = Math.round(
    (availableToday / totalForAvailability) * 100,
  );
  const leavePercent = Math.round(
    (plannedLeaveToday / totalForAvailability) * 100,
  );
  const trainingPercent = Math.max(
    0,
    100 - availablePercent - leavePercent,
  );
  const todayEntries = todayActivities.slice(0, 8);

  return (
    <main className="main-content dashboard-page">
      <header className="page-header dashboard-page-header">
        <div>
          <p className="eyebrow">DataTech Team</p>
          <h1>Attendance & Activity Dashboard</h1>
        </div>
      </header>

      {loading && <p>Loading dashboard...</p>}
      {error && <p className="range-error">{error}</p>}

      <section className="dashboard-kpis" aria-label="Team summary">
        {kpis.map(([label, value, note]) => (
          <article className="dashboard-kpi" key={label}>
            <div className="dashboard-kpi-icon" aria-hidden="true">
              {label === "Team members" ? "◎" :
                label === "Available today" ? "✓" :
                label === "Planned leave" ? "◉" : "▱"}
            </div>
            <div>
              <span>{label}</span>
              <strong>{value}</strong>
              <small>{note}</small>
            </div>
          </article>
        ))}
      </section>

      <section className="dashboard-content-grid">
        <article className="panel dashboard-overview">
          <h2>Team Availability Overview</h2>
          <div
            className="availability-chart"
            role="img"
            aria-label={`${availablePercent}% available, ${leavePercent}% planned leave, ${trainingPercent}% training`}
          >
            <span className="availability-part available" style={{ width: `${availablePercent}%` }}>
              {availablePercent > 10 ? availablePercent : ""}
            </span>
            <span className="availability-part leave" style={{ width: `${leavePercent}%` }}>
              {leavePercent > 10 ? leavePercent : ""}
            </span>
            <span className="availability-part training" style={{ width: `${trainingPercent}%` }}>
              {trainingPercent > 10 ? trainingPercent : ""}
            </span>
          </div>
          <div className="availability-legend">
            <span><i className="available-dot" />Available: {availableToday} ({availablePercent}%)</span>
            <span><i className="leave-dot" />Planned leave: {plannedLeaveToday} ({leavePercent}%)</span>
            <span><i className="training-dot" />Training: {trainingToday} ({trainingPercent}%)</span>
          </div>
          {lowBalanceCount > 0 && (
            <p className="muted">
              {lowBalanceCount} employee(s) have low VL or SL/EL balance.
            </p>
          )}
        </article>

        <article className="panel todays-activity">
          <h2>Today's Activity</h2>
          <div className="reference-table-scroll dashboard-activity-table">
            <table className="reference-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {todayEntries.map((activity) => {
                  const employee = employees.find(
                    (item) => item.id === activity.employee_id,
                  );
                  return (
                    <tr key={activity.id}>
                      <td>{employee?.name ?? "Employee"}</td>
                      <td>
                        <span className={`dashboard-status status-${activity.code.toLowerCase()}`}>
                          {["X", "H", "S", "E", "BL"].includes(activity.code)
                            ? "Planned leave"
                            : ["T", "I"].includes(activity.code)
                              ? "Training"
                              : activity.code}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {todayEntries.length === 0 && (
                  <tr>
                    <td colSpan={2}>No activities recorded for today.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      <section className="dashboard-secondary-grid">
        <article className="panel">
          <h2>Upcoming planned leave</h2>
          {activities
            .filter((activity) =>
              ["X", "H", "S", "E", "BL"].includes(activity.code),
            )
            .filter((activity) => activity.activity_date >= dashboardDate)
            .sort((a, b) => a.activity_date.localeCompare(b.activity_date))
            .slice(0, 8)
            .map((activity) => {
              const employee = employees.find(
                (item) => item.id === activity.employee_id,
              );
              return (
                <p key={activity.id}>
                  {activity.activity_date} — {employee?.name ?? "Employee"} — {activity.code}
                </p>
              );
            })}
        </article>

        <article className="panel">
          <h2>Overlapping planned leave</h2>
          {overlaps.length === 0 ? (
            <p className="muted">No overlapping planned leave found.</p>
          ) : (
            overlaps.slice(0, 6).map((overlap) => (
              <div className="overlap-row" key={overlap.activity_date}>
                <strong>{overlap.activity_date}</strong>
                <span>
                  {overlap.employee_count} employees:{" "}
                  {overlap.employees
                    .map(
                      (employee) =>
                        `${employee.employee_name} (${employee.codes.join(", ")})`,
                    )
                    .join("; ")}
                </span>
              </div>
            ))
          )}
        </article>
      </section>
    </main>
  );
}

// =====================================================
// TEAM PLANNER
// =====================================================

function TeamPlanner() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeLoading, setEmployeeLoading] = useState(true);
  const [employeeError, setEmployeeError] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [monthIndex, setMonthIndex] = useState(0);
  const [plannerMode, setPlannerMode] = useState<"month" | "year">("month");
  const [plannerYear] = useState(DEFAULT_PLANNER_YEAR);
  const [activities, setActivities] =
    useState<Record<string, string>>({});
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState("");
  const [holidays, setHolidays] = useState<ApiHoliday[]>([]);
  const [holidayError, setHolidayError] = useState("");
  const [selected, setSelected] = useState<{
    employeeId: number;
    day: number;
  } | null>(null);
  const [selectedCode, setSelectedCode] = useState("X");
  const [endDay, setEndDay] = useState<number | null>(null);

  useEffect(() => {
    const loadEmployees = async () => {
      try {
        const response = await apiFetch("/api/employees");
  
        if (!response.ok) {
          throw new Error(`Employee request failed: ${response.status}`);
        }
  
        const data = (await response.json()) as Employee[];
        setEmployees(data);
      } catch (error) {
        setEmployeeError(
          error instanceof Error
            ? error.message
            : "Unable to load employees",
        );
      } finally {
        setEmployeeLoading(false);
      }
    };
  
    loadEmployees();
  }, []);

  const loadActivities = async () => {
    try {
      setActivityLoading(true);
      setActivityError("");
      const response = await apiFetch(
        `/api/activities?year=${DEFAULT_PLANNER_YEAR}`,
      );
      if (!response.ok) {
        throw new Error(`Activity request failed: ${response.status}`);
      }

      const records = (await response.json()) as ActivityRecord[];
      const nextActivities: Record<string, string> = {};

      records.forEach((record) => {
        const [year, month, day] = record.activity_date.split("-").map(Number);
        if (year === DEFAULT_PLANNER_YEAR) {
          nextActivities[
            `${record.employee_id}-${month - 1}-${day}`
          ] = record.code;
        }
      });

      setActivities(nextActivities);
    } catch (error) {
      setActivityError(
        error instanceof Error
          ? error.message
          : "Unable to load activities",
      );
    } finally {
      setActivityLoading(false);
    }
  };

  useEffect(() => {
    loadActivities();
  }, []);

  useEffect(() => {
    const loadHolidays = async () => {
      try {
        setHolidayError("");
        const response = await apiFetch(
          `/api/holidays?year=${DEFAULT_PLANNER_YEAR}`,
        );
        if (!response.ok) {
          throw new Error(`Holiday request failed: ${response.status}`);
        }
        setHolidays((await response.json()) as ApiHoliday[]);
      } catch (error) {
        setHolidayError(
          error instanceof Error
            ? error.message
            : "Unable to load holidays",
        );
      }
    };

    loadHolidays();
  }, []);

  const getPlannerHoliday = (
    year: number,
    month: number,
    day: number,
  ): PlannerHoliday | undefined => {
    if (year !== DEFAULT_PLANNER_YEAR) return undefined;
    const isoDate = toIsoDate(year, month, day);
    const holiday = holidays.find(
      (item) => item.holiday_date === isoDate,
    );
    if (!holiday) return undefined;

    return {
      name: holiday.name,
      kind: holiday.kind,
      activityCode: holiday.code === "P" ? "P" : undefined,
      isWorkingDay: holiday.is_working_day === 1,
    };
  };

  const closeDialog = () => {
    setSelected(null);
    setEndDay(null);
  };

  // Close the dialog with the Escape key
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDialog();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const teams = Array.from(
    new Set(employees.map((employee) => employee.team))
  );
  
  const filteredEmployees = employees.filter(
    (employee) =>
      (employeeFilter === "all" ||
        employee.id === Number(employeeFilter)) &&
      (teamFilter === "all" ||
        employee.team === teamFilter)
  );

  const dayCount = new Date(plannerYear, monthIndex + 1, 0).getDate();

  const monthDates = Array.from(
    { length: dayCount },
    (_, index) => new Date(plannerYear, monthIndex, index + 1)
  );

  const yearDayCount = Math.round(
    (new Date(plannerYear + 1, 0, 1).getTime() -
      new Date(plannerYear, 0, 1).getTime()) / 86400000
  );

  const yearDates = Array.from(
    { length: yearDayCount },
    (_, index) => new Date(plannerYear, 0, index + 1)
  );

  const isYear = plannerMode === "year";
  const visibleDates = isYear ? yearDates : monthDates;

  const changeMonth = (amount: number) => {
    setMonthIndex((current) =>
      Math.min(11, Math.max(0, current + amount))
    );
  };

  const openActivity = (employeeId: number, date: Date) => {
    const month = date.getMonth();
    const day = date.getDate();

    setMonthIndex(month);
    setSelectedCode(activities[`${employeeId}-${month}-${day}`] || "X");
    setSelected({ employeeId, day });
    setEndDay(day);
  };

  const invalidRange =
    selected !== null &&
    (endDay === null ||
      !Number.isInteger(endDay) ||
      endDay < selected.day ||
      endDay > dayCount);

  const rangeDays =
    selected && endDay !== null && !invalidRange
      ? Array.from(
          { length: endDay - selected.day + 1 },
          (_, index) => selected.day + index
        )
      : [];

  // Weekends and holidays are never saved as leave or training
  const workingDays = rangeDays.filter(
    (day) => {
      const holiday = getPlannerHoliday(
        plannerYear,
        monthIndex,
        day,
      );
      return (
        !isWeekend(new Date(plannerYear, monthIndex, day)) &&
        (!holiday || holiday.isWorkingDay)
      );
    }
  );

  const skippedCount = rangeDays.length - workingDays.length;

  const saveActivity = async () => {
    if (!selected || workingDays.length === 0) return;

    try {
      setActivityError("");
      await Promise.all(
        workingDays.map((day) =>
          apiFetch("/api/activities/range", {
            method: "POST",
            headers: roleHeaders(true),
            body: JSON.stringify({
              employee_id: selected.employeeId,
              start_date: toIsoDate(plannerYear, monthIndex, day),
              end_date: toIsoDate(plannerYear, monthIndex, day),
              code: selectedCode,
              source: "planner",
            }),
          }).then((response) => {
            if (!response.ok) {
              throw new Error(`Save failed: ${response.status}`);
            }
          }),
        ),
      );
      await loadActivities();
      closeDialog();
    } catch (error) {
      setActivityError(
        error instanceof Error ? error.message : "Unable to save activity",
      );
    }
  };

  const deleteActivity = async () => {
    if (!selected || rangeDays.length === 0) return;

    try {
      setActivityError("");
      await Promise.all(
        rangeDays.map((day) =>
          apiFetch("/api/activities/range", {
            method: "DELETE",
            headers: roleHeaders(true),
            body: JSON.stringify({
              employee_id: selected.employeeId,
              start_date: toIsoDate(plannerYear, monthIndex, day),
              end_date: toIsoDate(plannerYear, monthIndex, day),
              code: selectedCode,
              source: "planner",
            }),
          }).then((response) => {
            if (!response.ok) {
              throw new Error(`Delete failed: ${response.status}`);
            }
          }),
        ),
      );
      await loadActivities();
      closeDialog();
    } catch (error) {
      setActivityError(
        error instanceof Error ? error.message : "Unable to delete activity",
      );
    }
  };

  const selectedEmployee = selected
    ? employees.find(
        (employee) => employee.id === selected.employeeId,
      )
    : null;

  const selectedHoliday = selected
    ? getPlannerHoliday(plannerYear, monthIndex, selected.day)
    : undefined;

  return (
    <main className="main-content planner-page">
      <header className="page-header planner-header">
        <div>
          <p className="eyebrow">{plannerYear} Team Planner</p>
          <h1>{isYear ? "Full Year" : months[monthIndex]}</h1>
        </div>

        {!isYear && (
          <div className="month-controls">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              disabled={monthIndex === 0}
            >
              Previous
            </button>
            <button type="button" onClick={() => setMonthIndex(0)}>
              January
            </button>
            <button
              type="button"
              onClick={() => changeMonth(1)}
              disabled={monthIndex === 11}
            >
              Next
            </button>
          </div>
        )}
      </header>

      <div className="planner-mode-controls">
        <button
          type="button"
          className={!isYear ? "active" : ""}
          onClick={() => setPlannerMode("month")}
        >
          Monthly
        </button>
        <button
          type="button"
          className={isYear ? "active" : ""}
          onClick={() => setPlannerMode("year")}
        >
          Full Year
        </button>
      </div>

      <section className="planner-filters" aria-label="Planner filters">
        <label htmlFor="employee-filter">
          Employee
          <select
            id="employee-filter"
            value={employeeFilter}
            onChange={(event) => setEmployeeFilter(event.target.value)}
          >
            <option value="all">All employees</option>
            {employees.map((employee) => (
              <option value={employee.id} key={employee.id}>
                {employee.name}
              </option>
            ))}
          </select>
        </label>

        <label htmlFor="team-filter">
          Team
          <select
            id="team-filter"
            value={teamFilter}
            onChange={(event) => setTeamFilter(event.target.value)}
          >
            <option value="all">All teams</option>
            {teams.map((team) => (
              <option value={team} key={team}>
                {team}
              </option>
            ))}
          </select>
        </label>

        {(employeeFilter !== "all" || teamFilter !== "all") && (
          <button
            type="button"
            onClick={() => {
              setEmployeeFilter("all");
              setTeamFilter("all");
            }}
          >
            Clear filters
          </button>
        )}

        <p className="filter-result-count">
          {filteredEmployees.length} employee
          {filteredEmployees.length === 1 ? "" : "s"} shown
        </p>

        {employeeLoading && <p>Loading employees…</p>}
        {employeeError && (
          <p className="range-error">{employeeError}</p>
        )}
        {holidayError && (
          <p className="range-error">{holidayError}</p>
        )}
        {activityLoading && <p>Loading activities…</p>}
        {activityError && (
          <p className="range-error">{activityError}</p>
        )}
      </section>

      <section className="legend" aria-label="Activity legend">
        {activityTypes.map(([code, label]) => (
          <span className={`legend-item code-${code}`} key={code}>
            {code} {label}
          </span>
        ))}
      </section>

      <section
        className={`planner-scroll${isYear ? " full-year-planner" : ""}`}
        aria-label={isYear ? "Full-year team planner" : "Monthly team planner"}
      >
        <table
          className={`planner-table${isYear ? " full-year-table" : ""}`}
        >
          <thead>
            <tr>
              <th className="employee-heading">Employee</th>
              {visibleDates.map((date) => (
                <th
                  className={isWeekend(date) ? "weekend" : ""}
                  key={date.toISOString()}
                >
                  <span>
                    {date.toLocaleDateString(
                      "en-US",
                      isYear ? { month: "short" } : { weekday: "narrow" }
                    )}
                  </span>
                  <strong>{date.getDate()}</strong>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {filteredEmployees.map((employee) => (
              <tr key={employee.id}>
                <th className="employee-cell">
                  <strong>{employee.name}</strong>
                  <small>{employee.job_title || employee.team}</small>
                </th>

                {visibleDates.map((date) => {
                  const month = date.getMonth();
                  const day = date.getDate();
                  const holiday = getPlannerHoliday(plannerYear, month, day);
                  const code =
                    holiday?.activityCode ??
                    activities[`${employee.id}-${month}-${day}`];
                  const label = `${holiday?.name ?? employee.name} — ${months[month]} ${day}`;

                  return (
                    <td
                      key={date.toISOString()}
                      className={[
                        isWeekend(date) ? "weekend" : "",
                        code ? `code-${code}` : "",
                      ].join(" ")}
                      title={label}
                      aria-label={`${label}${code ? `, ${code}` : ""}`}
                      tabIndex={0}
                      onClick={() => openActivity(employee.id, date)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openActivity(employee.id, date);
                        }
                      }}
                    >
                      {code || ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {selected && (
        <div className="dialog-backdrop" onClick={closeDialog}>
          <section
            className="activity-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="activity-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="activity-dialog-title">Activity</h2>

            <p>
              {selectedEmployee?.name} — {months[monthIndex]} {selected.day}
            </p>

            {selectedHoliday && (
              <p>
                {selectedHoliday.name} ({selectedHoliday.kind})
              </p>
            )}

            <label htmlFor="start-day">Start day</label>
            <input id="start-day" type="number" value={selected.day} readOnly />

            <label htmlFor="end-day">End day</label>
            <input
              id="end-day"
              type="number"
              min={selected.day}
              max={dayCount}
              value={endDay ?? ""}
              onChange={(event) =>
                setEndDay(
                  event.target.value === ""
                    ? null
                    : Number(event.target.value)
                )
              }
            />

            {invalidRange && (
              <p className="range-error">
                End day must be between the selected start day and the last
                day of the month.
              </p>
            )}

            {skippedCount > 0 && (
              <p>
                {skippedCount} weekend or holiday date(s) will not be saved.
              </p>
            )}

            <label htmlFor="activity-code">Activity code</label>
            <select
              id="activity-code"
              value={selectedCode}
              onChange={(event) => setSelectedCode(event.target.value)}
            >
              {activityTypes.map(([code, label]) => (
                <option value={code} key={code}>
                  {code} — {label}
                </option>
              ))}
            </select>

            <div className="dialog-actions">
              <button
                type="button"
                onClick={saveActivity}
                disabled={workingDays.length === 0}
              >
                Save
              </button>
              <button
                type="button"
                className="danger"
                onClick={deleteActivity}
                disabled={invalidRange}
              >
                Delete
              </button>
              <button type="button" onClick={closeDialog}>
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

type AffiliateHoliday = {
  id: number;
  year: number;
  holiday_date: string;
  name: string;
  kind: string;
  code: string | null;
  is_working_day: number;
  country: string;
  affiliate: string | null;
  source: string;
  status: string;
};

type LeaveBalance = {
  id: number;
  employee_id: number;
  year: number;
  employee_name: string;
  team: string;
  conversion_date: string | null;
  remaining_vl: number | null;
  remaining_sl_el: number | null;
  remaining_bl: number | null;
  notes: string | null;
  entered_by_employee: number;
  updated_at: string;
};

function Administration() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [affiliateHolidays, setAffiliateHolidays] = useState<AffiliateHoliday[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [holidayForm, setHolidayForm] = useState({
    holiday_date: "",
    name: "",
    country: "",
    affiliate: "",
  });
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const [balanceForm, setBalanceForm] = useState({
    conversion_date: "",
    remaining_vl: "",
    remaining_sl_el: "",
    remaining_bl: "",
    notes: "",
  });

  const loadData = async () => {
    try {
      setLoading(true);
      setError("");
      const [employeesResponse, holidaysResponse, balancesResponse] =
        await Promise.all([
          apiFetch("/api/employees"),
          apiFetch("/api/holidays?year=2027&code=L"),
          apiFetch("/api/leave-balances?year=2027"),
        ]);

      if (
        employeesResponse.status !== 200 ||
        holidaysResponse.status !== 200 ||
        balancesResponse.status !== 200
      ) {
        throw new Error("One or more Administration requests failed");
      }

      setEmployees((await employeesResponse.json()) as Employee[]);
      setAffiliateHolidays((await holidaysResponse.json()) as AffiliateHoliday[]);
      setBalances((await balancesResponse.json()) as LeaveBalance[]);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load Administration data",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!selectedEmployee) return;
    const existing = balances.find(
      (balance) => balance.employee_id === Number(selectedEmployee),
    );
    setBalanceForm({
      conversion_date: existing?.conversion_date || "",
      remaining_vl: existing?.remaining_vl?.toString() || "",
      remaining_sl_el: existing?.remaining_sl_el?.toString() || "",
      remaining_bl: existing?.remaining_bl?.toString() || "",
      notes: existing?.notes || "",
    });
  }, [selectedEmployee, balances]);

  const createAffiliateHoliday = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!holidayForm.holiday_date || !holidayForm.name) return;

    try {
      const response = await apiFetch("/api/holidays", {
        method: "POST",
        headers: roleHeaders(true),
        body: JSON.stringify({
          year: 2027,
          holiday_date: holidayForm.holiday_date,
          name: holidayForm.name,
          kind: "Affiliate holiday",
          code: "L",
          is_working_day: false,
          country: holidayForm.country || null,
          affiliate: holidayForm.affiliate || null,
          source: "manual",
          status: "draft",
        }),
      });
      if (!response.ok) throw new Error(`Add holiday failed: ${response.status}`);
      setHolidayForm({ holiday_date: "", name: "", country: "", affiliate: "" });
      await loadData();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to add affiliate holiday",
      );
    }
  };

  const deleteAffiliateHoliday = async (holidayId: number) => {
    try {
      const response = await apiFetch(`/api/holidays/${holidayId}`, {
        method: "DELETE",
        headers: roleHeaders(),
      });
      if (!response.ok) throw new Error(`Delete holiday failed: ${response.status}`);
      await loadData();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to delete affiliate holiday",
      );
    }
  };

  const saveLeaveBalance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedEmployee) return;

    const numberOrNull = (value: string) =>
      value === "" ? null : Number(value);

    try {
      const response = await apiFetch("/api/leave-balances", {
        method: "PUT",
        headers: roleHeaders(true),
        body: JSON.stringify({
          employee_id: Number(selectedEmployee),
          year: 2027,
          conversion_date: balanceForm.conversion_date || null,
          remaining_vl: numberOrNull(balanceForm.remaining_vl),
          remaining_sl_el: numberOrNull(balanceForm.remaining_sl_el),
          remaining_bl: numberOrNull(balanceForm.remaining_bl),
          notes: balanceForm.notes || null,
          entered_by_employee: true,
        }),
      });
      if (!response.ok) throw new Error(`Save balance failed: ${response.status}`);
      await loadData();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to save leave balance",
      );
    }
  };

  return (
    <main className="main-content administration-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Affiliate holidays & leave balances</h1>
        </div>
        <div className="date">2027 Planning Year</div>
      </header>

      {loading && <p>Loading Administration data...</p>}
      {error && <p className="range-error">{error}</p>}

      <section className="panel">
        <h2>Affiliate holidays (L)</h2>
        <p className="muted">
          Manage holidays for supported countries or affiliates. These are separate from Philippine P holidays.
        </p>
        <form className="administration-form" onSubmit={createAffiliateHoliday}>
          <label>
            Date
            <input
              type="date"
              value={holidayForm.holiday_date}
              onChange={(event) =>
                setHolidayForm((current) => ({
                  ...current,
                  holiday_date: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Holiday name
            <input
              value={holidayForm.name}
              onChange={(event) =>
                setHolidayForm((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
              required
            />
          </label>
          <label>
            Country
            <input
              value={holidayForm.country}
              onChange={(event) =>
                setHolidayForm((current) => ({
                  ...current,
                  country: event.target.value,
                }))
              }
            />
          </label>
          <label>
            Affiliate/entity
            <input
              value={holidayForm.affiliate}
              onChange={(event) =>
                setHolidayForm((current) => ({
                  ...current,
                  affiliate: event.target.value,
                }))
              }
            />
          </label>
          <button type="submit">Add affiliate holiday</button>
        </form>

        <div className="reference-table-scroll">
          <table className="reference-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Name</th>
                <th>Country</th>
                <th>Affiliate/entity</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {affiliateHolidays.map((holiday) => (
                <tr key={holiday.id}>
                  <td>{holiday.holiday_date}</td>
                  <td>{holiday.name}</td>
                  <td>{holiday.country || "-"}</td>
                  <td>{holiday.affiliate || "-"}</td>
                  <td>{holiday.status}</td>
                  <td>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => deleteAffiliateHoliday(holiday.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Manual 2027 leave conversion balances</h2>
        <p className="muted">
          2.5 vacation leave days accrue monthly. At conversion/around end of March,
          employees enter their remaining balance after considering leave used.
        </p>
        <div className="administration-form">
          <label>
            Employee
            <select
              value={selectedEmployee}
              onChange={(event) => setSelectedEmployee(event.target.value)}
            >
              <option value="">Select employee</option>
              {employees.map((employee) => (
                <option value={employee.id} key={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {selectedEmployee && (
          <form className="administration-form" onSubmit={saveLeaveBalance}>
            <label>
              Conversion date
              <input
                type="date"
                value={balanceForm.conversion_date}
                onChange={(event) =>
                  setBalanceForm((current) => ({
                    ...current,
                    conversion_date: event.target.value,
                  }))
                }
              />
            </label>
            {([
              ["remaining_vl", "Remaining vacation leave"],
              ["remaining_sl_el", "Remaining sick/emergency leave"],
              ["remaining_bl", "Remaining birthday leave"],
            ] as const).map(([field, label]) => (
              <label key={field}>
                {label}
                <input
                  type="number"
                  step="0.5"
                  value={balanceForm[field]}
                  onChange={(event) =>
                    setBalanceForm((current) => ({
                      ...current,
                      [field]: event.target.value,
                    }))
                  }
                />
              </label>
            ))}
            <label className="administration-wide-field">
              Notes
              <textarea
                value={balanceForm.notes}
                onChange={(event) =>
                  setBalanceForm((current) => ({
                    ...current,
                    notes: event.target.value,
                  }))
                }
              />
            </label>
            <button type="submit">Save converted balance</button>
          </form>
        )}

        <div className="reference-table-scroll">
          <table className="reference-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Conversion date</th>
                <th>VL</th>
                <th>SL/EL</th>
                <th>BL</th>
                <th>Entered by employee</th>
              </tr>
            </thead>
            <tbody>
              {balances.map((balance) => (
                <tr key={balance.id}>
                  <td>{balance.employee_name}</td>
                  <td>{balance.conversion_date || "-"}</td>
                  <td>{balance.remaining_vl ?? "-"}</td>
                  <td>{balance.remaining_sl_el ?? "-"}</td>
                  <td>{balance.remaining_bl ?? "-"}</td>
                  <td>{balance.entered_by_employee ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function MyActivities() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      apiFetch("/api/employees"),
      apiFetch(`/api/activities?year=${DEFAULT_PLANNER_YEAR}`),
    ])
      .then(async ([employeeResponse, activityResponse]) => {
        if (!employeeResponse.ok || !activityResponse.ok) {
          throw new Error("Unable to load My Activities");
        }
        setEmployees((await employeeResponse.json()) as Employee[]);
        setActivities((await activityResponse.json()) as ActivityRecord[]);
      })
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load My Activities",
        ),
      );
  }, []);

  const visibleActivities = activities.filter(
    (activity) =>
      !employeeId ||
      activity.employee_id === Number(employeeId),
  );

  return (
    <main className="main-content reference-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Personal schedule</p>
          <h1>My Activities</h1>
        </div>
      </header>
      {error && <p className="range-error">{error}</p>}
      <section className="panel">
        <label>
          Employee
          <select
            value={employeeId}
            onChange={(event) => setEmployeeId(event.target.value)}
          >
            <option value="">All employees</option>
            {employees.map((employee) => (
              <option value={employee.id} key={employee.id}>
                {employee.name}
              </option>
            ))}
          </select>
        </label>
        <div className="reference-table-scroll">
          <table className="reference-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Employee</th>
                <th>Code</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {visibleActivities.map((activity) => (
                <tr key={activity.id}>
                  <td>{activity.activity_date}</td>
                  <td>
                    {employees.find(
                      (employee) => employee.id === activity.employee_id,
                    )?.name ?? activity.employee_id}
                  </td>
                  <td>{activity.code}</td>
                  <td>{activity.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function Reports() {
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [overlaps, setOverlaps] = useState<ActivityOverlap[]>([]);
  const [leaveSummary, setLeaveSummary] = useState<LeaveCalculation[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      apiFetch(`/api/activities?year=${DEFAULT_PLANNER_YEAR}`),
      apiFetch(
        `/api/activities/overlaps?year=${DEFAULT_PLANNER_YEAR}&minimum_employees=2`,
      ),
      apiFetch(
        `/api/leave-summary?year=${DEFAULT_PLANNER_YEAR}&as_of_date=2027-12-31`,
      ),
    ])
      .then(async ([activitiesResponse, overlapsResponse, leaveResponse]) => {
        if (
          !activitiesResponse.ok ||
          !overlapsResponse.ok ||
          !leaveResponse.ok
        ) {
          throw new Error("Unable to load Reports");
        }
        setActivities((await activitiesResponse.json()) as ActivityRecord[]);
        setOverlaps((await overlapsResponse.json()) as ActivityOverlap[]);
        setLeaveSummary((await leaveResponse.json()) as LeaveCalculation[]);
      })
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load Reports",
        ),
      );
  }, []);

  return (
    <main className="main-content reference-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Planning reports</p>
          <h1>Reports</h1>
        </div>
      </header>
      {error && <p className="range-error">{error}</p>}
      <section className="dashboard-kpis">
        <article className="dashboard-kpi">
          <div><span>Activities</span><strong>{activities.length}</strong></div>
        </article>
        <article className="dashboard-kpi">
          <div><span>Overlap dates</span><strong>{overlaps.length}</strong></div>
        </article>
        <article className="dashboard-kpi">
          <div><span>Employees with balances</span><strong>{leaveSummary.length}</strong></div>
        </article>
      </section>
      <section className="panel">
        <h2>Overlapping planned leave</h2>
        {overlaps.length === 0 ? (
          <p className="muted">No overlaps found.</p>
        ) : (
          overlaps.map((overlap) => (
            <p key={overlap.activity_date}>
              {overlap.activity_date}: {overlap.employee_count} employees —{" "}
              {overlap.employees
                .map((employee) => employee.employee_name)
                .join(", ")}
            </p>
          ))
        )}
      </section>
    </main>
  );
}

type LeaveCalculation = {
 employee_id: number;
 employee_name: string;
 team: string;
 year: number;
 as_of_date: string;
 conversion_date: string | null;
 accrued_vl: number;
 accrued_sl_el: number;
 vl_base: number;
 sl_el_base: number;
 bl_base: number;
 used_vl: number;
 used_sl_el: number;
 used_bl: number;
 remaining_vl: number;
 remaining_sl_el: number;
 remaining_bl: number;
 manual_override: boolean;
};

function LeaveBalancesPage() {
 const [calculations, setCalculations] = useState<LeaveCalculation[]>([]);
 const [asOfDate, setAsOfDate] = useState("2027-03-31");
 const [error, setError] = useState("");
 const [loading, setLoading] = useState(true);

 useEffect(() => {
   const loadCalculations = async () => {
     try {
       setLoading(true);
       setError("");
       const response = await apiFetch(
         `/api/leave-summary?year=2027&as_of_date=${asOfDate}`,
       );
       if (!response.ok) {
         throw new Error(`Leave calculation request failed: ${response.status}`);
       }
       setCalculations((await response.json()) as LeaveCalculation[]);
     } catch (requestError) {
       setError(
         requestError instanceof Error
           ? requestError.message
           : "Unable to load leave calculations",
       );
     } finally {
       setLoading(false);
     }
   };

   loadCalculations();
 }, [asOfDate]);

 return (
   <main className="main-content reference-page">
     <header className="page-header">
       <div>
         <p className="eyebrow">Leave management</p>
         <h1>Leave Balances</h1>
       </div>
       <label>
         As of date
         <input
           type="date"
           value={asOfDate}
           onChange={(event) => setAsOfDate(event.target.value)}
         />
       </label>
     </header>

     {loading && <p>Loading leave balances...</p>}
     {error && <p className="range-error">{error}</p>}

     <section className="panel">
       <div className="reference-table-scroll">
         <table className="reference-table">
           <thead>
             <tr>
               <th>Employee</th>
               <th>Team</th>
               <th>Accrued VL</th>
               <th>Used VL</th>
               <th>Remaining VL</th>
               <th>Accrued SL/EL</th>
               <th>Used SL/EL</th>
               <th>Remaining SL/EL</th>
               <th>Birthday base</th>
               <th>Used BL</th>
               <th>Remaining BL</th>
               <th>Override</th>
             </tr>
           </thead>
           <tbody>
             {calculations.map((calculation) => (
               <tr key={calculation.employee_id}>
                 <td>{calculation.employee_name}</td>
                 <td>{calculation.team}</td>
                 <td>{calculation.accrued_vl}</td>
                 <td>{calculation.used_vl}</td>
                 <td>{calculation.remaining_vl}</td>
                 <td>{calculation.accrued_sl_el}</td>
                 <td>{calculation.used_sl_el}</td>
                 <td>{calculation.remaining_sl_el}</td>
                 <td>{calculation.bl_base}</td>
                 <td>{calculation.used_bl}</td>
                 <td>{calculation.remaining_bl}</td>
                 <td>{calculation.manual_override ? "Yes" : "No"}</td>
               </tr>
             ))}
           </tbody>
         </table>
       </div>
       <p className="muted">
         Planner calculations do not represent official HR approval. Plotted
         leave is treated as approved and deducted automatically.
       </p>
     </section>
   </main>
 );
}

type ReferenceEmployee = {
  id: number;
  workbook_row: number;
  name: string;
};

type ReferenceAllocation = {
  id: number;
  workbook_row: number;
  name: string;
  unused_2025: number | null;
  days_due_2026: number | null;
  planned_vl: number | null;
  sick_emergency: number | null;
  days_remaining: number | null;
  planned_percent: number | null;
};

type ReferenceActivity = {
  id: number;
  employee_id: number;
  activity_date: string;
  code: string;
  source: string;
};

type LeaveSummaryRecord = {
  id: number;
  activity_date: string;
  day_name: string | null;
  employee_name: string;
  leave_type: string;
  code: string | null;
};

type ReconciliationMismatch = {
  employee_name: string;
  activity_date: string;
  grid_code: string;
  leave_summary_code: string;
};

type ReconciliationRecord = {
  employee_name: string;
  activity_date: string;
  code: string;
};

type ReconciliationResponse = {
  authority: string;
  grid_primary_source: string;
  leave_summary_primary_source: string;
  normalization_note: string;
  counts: {
    grid_records: number;
    leave_summary_records: number;
    matched: number;
    code_mismatches: number;
    leave_summary_only: number;
    grid_only: number;
  };
  code_mismatches: ReconciliationMismatch[];
  leave_summary_only: ReconciliationRecord[];
  grid_only: ReconciliationRecord[];
  unmapped_summary_types: string[];
};

function Reference2026() {
  const [employees, setEmployees] = useState<ReferenceEmployee[]>([]);
  const [allocations, setAllocations] = useState<ReferenceAllocation[]>([]);
  const [activities, setActivities] = useState<ReferenceActivity[]>([]);
  const [leaveSummary, setLeaveSummary] = useState<LeaveSummaryRecord[]>([]);
  const [reconciliation, setReconciliation] =
    useState<ReconciliationResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadReferenceData = async () => {
      try {
        const paths = [
          "/api/reference/2026/employees",
          "/api/reference/2026/allocations",
          "/api/reference/2026/activities",
          "/api/reference/2026/leave-summary",
          "/api/reference/2026/reconciliation",
        ];
        const responses = await Promise.all(
          paths.map((path) => apiFetch(path)),
        );

        if (responses.some((response) => !response.ok)) {
          throw new Error("One or more 2026 reference requests failed");
        }

        const [
          employeeData,
          allocationData,
          activityData,
          summaryData,
          reconciliationData,
        ] =
          await Promise.all(responses.map((response) => response.json()));

        setEmployees(employeeData as ReferenceEmployee[]);
        setAllocations(allocationData as ReferenceAllocation[]);
        setActivities(activityData as ReferenceActivity[]);
        setLeaveSummary(summaryData as LeaveSummaryRecord[]);
        setReconciliation(
          reconciliationData as ReconciliationResponse,
        );
      } catch (requestError) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load 2026 reference data",
        );
      } finally {
        setLoading(false);
      }
    };

    loadReferenceData();
  }, []);

  const activityMap = new Map(
    activities.map((activity) => [
      `${activity.employee_id}-${activity.activity_date}`,
      activity.code,
    ]),
  );
  const yearDates = Array.from(
    { length: 365 },
    (_, index) => new Date(2026, 0, index + 1),
  );
  const formatNumber = (value: number | null) =>
    value === null ? "-" : String(value);

  return (
    <main className="main-content reference-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Workbook Reference</p>
          <h1>2026 Planner Reference</h1>
        </div>
        <div className="date">Read-only workbook data</div>
      </header>

      {loading && <p>Loading 2026 reference data...</p>}
      {error && <p className="range-error">{error}</p>}

      {reconciliation && (
        <section className="panel">
          <h2>2026 reconciliation</h2>
          <p className="muted">
            Authority: {reconciliation.authority}
          </p>
          <p className="muted">
            {reconciliation.normalization_note}
          </p>

          <div className="kpi-grid reconciliation-kpis">
            <article className="kpi-card">
              <span>Grid records</span>
              <strong>{reconciliation.counts.grid_records}</strong>
            </article>
            <article className="kpi-card">
              <span>LeaveSummary records</span>
              <strong>{reconciliation.counts.leave_summary_records}</strong>
            </article>
            <article className="kpi-card">
              <span>Matched</span>
              <strong>{reconciliation.counts.matched}</strong>
            </article>
            <article className="kpi-card">
              <span>Grid-only</span>
              <strong>{reconciliation.counts.grid_only}</strong>
            </article>
          </div>

          <div className="reference-table-scroll">
            <table className="reference-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Name</th>
                  <th>Grid code</th>
                  <th>LeaveSummary code</th>
                </tr>
              </thead>
              <tbody>
                {reconciliation.code_mismatches.map((mismatch) => (
                  <tr key={`${mismatch.employee_name}-${mismatch.activity_date}`}>
                    <td>{mismatch.activity_date}</td>
                    <td>{mismatch.employee_name}</td>
                    <td>{mismatch.grid_code}</td>
                    <td>{mismatch.leave_summary_code}</td>
                  </tr>
                ))}
                {reconciliation.code_mismatches.length === 0 && (
                  <tr>
                    <td colSpan={4}>No code mismatches found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <h3>Grid-only records</h3>
          <div className="reference-table-scroll">
            <table className="reference-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Name</th>
                  <th>Grid code</th>
                </tr>
              </thead>
              <tbody>
                {reconciliation.grid_only.slice(0, 100).map((record) => (
                  <tr
                    key={`${record.employee_name}-${record.activity_date}-${record.code}`}
                  >
                    <td>{record.activity_date}</td>
                    <td>{record.employee_name}</td>
                    <td>{record.code}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel">
        <h2>Leave allocations</h2>
        <div className="reference-table-scroll">
          <table className="reference-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Unused 2025</th>
                <th>Days due 2026</th>
                <th>Planned VL</th>
                <th>SL/EL</th>
                <th>Days remained</th>
                <th>% Planned</th>
              </tr>
            </thead>
            <tbody>
              {allocations.map((allocation) => (
                <tr key={allocation.id}>
                  <td>{allocation.name}</td>
                  <td>{formatNumber(allocation.unused_2025)}</td>
                  <td>{formatNumber(allocation.days_due_2026)}</td>
                  <td>{formatNumber(allocation.planned_vl)}</td>
                  <td>{formatNumber(allocation.sick_emergency)}</td>
                  <td>{formatNumber(allocation.days_remaining)}</td>
                  <td>
                    {allocation.planned_percent === null
                      ? "-"
                      : `${(allocation.planned_percent * 100).toFixed(1)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section
        className="planner-scroll full-year-planner reference-grid"
        aria-label="2026 reference planner"
      >
        <table className="planner-table full-year-table">
          <thead>
            <tr>
              <th className="employee-heading">Employee</th>
              {yearDates.map((date) => {
                const weekend = isWeekend(date);
                return (
                  <th
                    className={weekend ? "weekend" : ""}
                    key={date.toISOString()}
                  >
                    <span>
                      {date.toLocaleDateString("en-US", { month: "short" })}
                    </span>
                    <strong>{date.getDate()}</strong>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {employees.map((employee) => (
              <tr key={employee.id}>
                <th className="employee-cell">
                  <strong>{employee.name}</strong>
                </th>
                {yearDates.map((date) => {
                  const isoDate = `${date.getFullYear()}-${String(
                    date.getMonth() + 1,
                  ).padStart(2, "0")}-${String(date.getDate()).padStart(
                    2,
                    "0",
                  )}`;
                  const code = activityMap.get(
                    `${employee.id}-${isoDate}`,
                  );
                  const weekend = isWeekend(date);
                  return (
                    <td
                      key={date.toISOString()}
                      className={[
                        weekend ? "weekend" : "",
                        code ? `code-${code}` : "",
                      ].join(" ")}
                      title={`${employee.name} — ${isoDate}${code ? ` — ${code}` : ""}`}
                    >
                      {code || ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <h2>LeaveSummary worksheet</h2>
        <div className="reference-table-scroll">
          <table className="reference-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Day</th>
                <th>Name</th>
                <th>Leave type</th>
                <th>Code</th>
              </tr>
            </thead>
            <tbody>
              {leaveSummary.slice(0, 300).map((record) => (
                <tr key={record.id}>
                  <td>{record.activity_date}</td>
                  <td>{record.day_name || "-"}</td>
                  <td>{record.employee_name}</td>
                  <td>{record.leave_type}</td>
                  <td>{record.code || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

// =====================================================
// MAIN APP
// =====================================================

const getView = () =>
  window.location.hash === "#team-planner" ? "planner" : "dashboard";

const toHash = (item: string) =>
  `#${item.toLowerCase().replaceAll(" ", "-")}`;

const navigationIcons: Record<string, string> = {
  Dashboard: "▦",
  "Team Planner": "▤",
  "My Activities": "○",
  "Leave Balances": "◫",
  Reports: "▥",
  "2026 Reference": "▣",
  Administration: "⚙",
};

function ApplicationHeader({
  role,
  setRole,
}: {
  role: string;
  setRole: (role: string) => void;
}) {
  return (
    <header className="application-header">
      <div className="application-title">
        <img
          className="header-datatech-logo"
          src={datatechLogo}
          alt="DataTech"
        />
        <h1>RBS Data Tech Attendance Planner</h1>
      </div>
      <div className="application-header-actions">
        <div className="planning-year">{DEFAULT_PLANNER_YEAR} Planning Year</div>
        {isDevelopment && (
          <label className="role-switcher">
            Development role
            <select
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              <option value="employee">Employee</option>
              <option value="team_lead">Team Lead</option>
              <option value="administrator">Administrator</option>
            </select>
          </label>
        )}
      </div>
    </header>
  );
}

function App() {
  const [view, setView] = useState(getView);
  const [hash, setHash] = useState(window.location.hash);
  const [role, setRole] = useState(
    () => localStorage.getItem("rbs-role") || "administrator",
  );

  const changeRole = (nextRole: string) => {
    localStorage.setItem("rbs-role", nextRole);
    setRole(nextRole);
  };

  useEffect(() => {
    const updateView = () => {
      setView(getView());
      setHash(window.location.hash);
    };

    window.addEventListener("hashchange", updateView);
    return () => window.removeEventListener("hashchange", updateView);
  }, []);

  const currentHash = hash || "#dashboard";
  const comingSoon = navigation
    .slice(2)
    .find((item) => toHash(item) === currentHash);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img src={sgsLogo} alt="SGS" />
          <img src={gbsLogo} alt="Global Business Services" />
        </div>

        <nav aria-label="Main navigation">
          {navigation.filter((item) =>
            item !== "Administration" || role === "administrator"
          ).filter((item) =>
            item !== "2026 Reference" ||
            role === "administrator" ||
            role === "team_lead"
          ).map((item) => (
            <a
              key={item}
              href={toHash(item)}
              className={toHash(item) === currentHash ? "active" : ""}
            >
              <span className="nav-icon" aria-hidden="true">
                {navigationIcons[item]}
              </span>
              {item}
            </a>
          ))}
        </nav>
      </aside>

      <div className="app-main">
        <ApplicationHeader role={role} setRole={changeRole} />
        <div className="app-page">
          {currentHash === "#2026-reference" &&
          (role === "administrator" || role === "team_lead") ? (
            <Reference2026 />
          ) : currentHash === "#administration" && role === "administrator" ? (
            <Administration />
          ) : currentHash === "#leave-balances" ? (
            <LeaveBalancesPage />
          ) : currentHash === "#my-activities" ? (
            <MyActivities />
          ) : currentHash === "#reports" ? (
            <Reports />
          ) : view === "planner" ? (
            <TeamPlanner />
          ) : comingSoon ? (
            <main className="main-content">
              <h1>{comingSoon}</h1>
              <p className="muted">Coming soon.</p>
            </main>
          ) : (
            <Dashboard />
          )}
        </div>
      </div>
    </div>
  );
}

export default App;