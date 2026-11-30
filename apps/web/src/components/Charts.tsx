import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CountBucket, TimelinePoint } from "../types.js";

const AXIS = { stroke: "#8b949e", fontSize: 12 };
const GRID = "#30363d";

const SEVERITY_COLORS: Record<string, string> = {
  critical: "#f85149",
  high: "#ff7b4f",
  medium: "#d29922",
  low: "#58a6ff",
  info: "#8b949e",
};

const CATEGORY_PALETTE = ["#58a6ff", "#3fb950", "#d29922", "#bc8cff", "#f85149", "#8b949e"];

function tooltipStyle() {
  return {
    contentStyle: { background: "#161b22", border: "1px solid #30363d", borderRadius: 8, color: "#e6edf3" },
    labelStyle: { color: "#8b949e" },
  };
}

export function TimelineChart({ data }: { data: TimelinePoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <defs>
          <linearGradient id="gFindings" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#58a6ff" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#58a6ff" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gReviews" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3fb950" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#3fb950" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tick={AXIS} tickLine={false} />
        <YAxis tick={AXIS} tickLine={false} allowDecimals={false} />
        <Tooltip {...tooltipStyle()} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area type="monotone" dataKey="findings" stroke="#58a6ff" fill="url(#gFindings)" strokeWidth={2} />
        <Area type="monotone" dataKey="reviews" stroke="#3fb950" fill="url(#gReviews)" strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function SeverityChart({ data }: { data: CountBucket[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="key" tick={AXIS} tickLine={false} />
        <YAxis tick={AXIS} tickLine={false} allowDecimals={false} />
        <Tooltip {...tooltipStyle()} cursor={{ fill: "#ffffff10" }} />
        <Bar dataKey="count" radius={[4, 4, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.key} fill={SEVERITY_COLORS[d.key] ?? "#58a6ff"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryChart({ data }: { data: CountBucket[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie data={data} dataKey="count" nameKey="key" innerRadius={55} outerRadius={90} paddingAngle={2}>
          {data.map((d, i) => (
            <Cell key={d.key} fill={CATEGORY_PALETTE[i % CATEGORY_PALETTE.length]} />
          ))}
        </Pie>
        <Tooltip {...tooltipStyle()} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}
