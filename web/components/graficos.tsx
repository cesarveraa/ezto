"use client"

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

const NARANJA = "#f97316"
const EJE = { stroke: "hsl(var(--muted-foreground))", fontSize: 12, tickLine: false, axisLine: false } as const

type Punto = { etiqueta: string; valor: number; detalle?: string }

function Globo({ active, payload, nombre, ver }: { active?: boolean; payload?: readonly { payload?: Punto }[]; nombre: string; ver: (n: number) => string }) {
  const p = active ? payload?.[0]?.payload : undefined
  if (!p) return null
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <p className="text-muted-foreground">{p.detalle ?? p.etiqueta}</p>
      <p>
        {nombre}: <strong>{ver(p.valor)}</strong>
      </p>
    </div>
  )
}

type Props = { datos: Punto[]; nombre: string; titulo: string; ver?: (n: number) => string; eje?: (n: number) => string; alto?: number }

export function Barras({ datos, nombre, titulo, ver = String, eje = String, alto = 300 }: Props) {
  return (
    <div role="img" aria-label={`${titulo}. ${datos.map((d) => `${d.detalle ?? d.etiqueta}: ${ver(d.valor)}`).join("; ")}`}>
      <ResponsiveContainer width="100%" height={alto}>
        <BarChart data={datos} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="etiqueta" {...EJE} minTickGap={12} />
          <YAxis {...EJE} width={44} allowDecimals={false} tickFormatter={eje} />
          <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.6 }} content={<Globo nombre={nombre} ver={ver} />} isAnimationActive={false} />
          <Bar dataKey="valor" fill={NARANJA} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Barras acostadas, para nombres largos. El número va al lado de cada barra. */
export function Ranking({ datos, titulo }: { datos: Punto[]; titulo: string }) {
  const mayor = Math.max(...datos.map((d) => d.valor), 1)
  return (
    <ul className="space-y-3" aria-label={titulo}>
      {datos.map((d) => (
        <li key={d.etiqueta} className="space-y-1 text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate">{d.etiqueta}</span>
            <span className="tabular-nums text-muted-foreground">{d.valor}</span>
          </div>
          <div className="h-2 rounded bg-muted">
            <div className="h-2 rounded bg-orange-500" style={{ width: `${(100 * d.valor) / mayor}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function Linea({ datos, nombre, titulo, ver = String, eje = String, alto = 300 }: Props) {
  return (
    <div role="img" aria-label={`${titulo}. ${datos.map((d) => `${d.detalle ?? d.etiqueta}: ${ver(d.valor)}`).join("; ")}`}>
      <ResponsiveContainer width="100%" height={alto}>
        <LineChart data={datos} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="etiqueta" {...EJE} />
          <YAxis {...EJE} width={44} allowDecimals={false} tickFormatter={eje} />
          <Tooltip cursor={{ stroke: "hsl(var(--border))" }} content={<Globo nombre={nombre} ver={ver} />} isAnimationActive={false} />
          <Line dataKey="valor" stroke={NARANJA} strokeWidth={2} dot={{ r: 4, fill: NARANJA, strokeWidth: 0 }} activeDot={{ r: 6 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
