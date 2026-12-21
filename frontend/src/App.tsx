const navigation = [
  "Dashboard",
  "Team Planner",
  "My Activities",
  "Leave Balances",
  "Reports",
  "Administration",
];

const employees = [
  { name: "Amelia Santos", team: "DataTech", status: "Available" },
  { name: "Ben Cruz", team: "DataTech", status: "Planned leave" },
  { name: "Chloe Reyes", team: "DataTech", status: "Training" },
  { name: "Daniel Mendoza", team: "DataTech", status: "Available" },
];

function App() {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">RBS</div>

        <nav aria-label="Main navigation">
          {navigation.map((item, index) => (
            <a
              href={`#${item.toLowerCase().replaceAll(" ", "-")}`}
              className={index === 0 ? "active" : ""}
              key={item}
            >
              {item}
            </a>
          ))}
        </nav>
      </aside>

      <main className="main-content">
        <header className="page-header">
          <div>
            <p className="eyebrow">DataTech Team</p>
            <h1>Attendance & Activity Dashboard</h1>
          </div>
          <div className="date">21 December 2026</div>
        </header>

        <section className="kpi-grid" aria-label="Team summary">
          <article className="kpi-card">
            <span>Team members</span>
            <strong>13</strong>
            <small>Synthetic data</small>
          </article>
          <article className="kpi-card">
            <span>Available today</span>
            <strong>8</strong>
            <small>Estimated availability</small>
          </article>
          <article className="kpi-card">
            <span>Planned leave</span>
            <strong>3</strong>
            <small>Today</small>
          </article>
          <article className="kpi-card">
            <span>Training</span>
            <strong>2</strong>
            <small>Today</small>
          </article>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Preview</p>
              <h2>Team availability</h2>
            </div>
            <button type="button">Open planner</button>
          </div>

          <div className="employee-table">
            {employees.map((employee) => (
              <div className="employee-row" key={employee.name}>
                <div className="employee-name">
                  <span className="avatar">{employee.name.charAt(0)}</span>
                  <div>
                    <strong>{employee.name}</strong>
                    <small>{employee.team}</small>
                  </div>
                </div>
                <span
                  className={`status status-${employee.status
                    .toLowerCase()
                    .replaceAll(" ", "-")}`}
                >
                  {employee.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;