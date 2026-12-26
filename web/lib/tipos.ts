/** Lo que responde la API. */

export type Miembro = {
  id: string
  number: string
  name: string
  email: string
  phone: string
  nfc_id: string | null
  status: "activo" | "inactivo" | "suspendido"
  join_date: string
  /** Con el nivel de acceso limitado no se ven montos. */
  balance: number | null
  has_account: boolean
  plan: string | null
  end_date: string | null
}
export type MiFicha = Miembro & {
  balance: number
  active: boolean
  auto_renew: boolean
  membership_id: string | null
  pending_plan: string | null
  inside: boolean
  visits_this_month: number
}
export type Plan = {
  id: string
  name: string
  description: string
  capacity: number
  duration_months: number
  price: number
  services_offered: string[]
  active: boolean
  members: number
}
export type Promocion = {
  id: string
  name: string
  description: string
  start_date: string
  end_date: string
  discount_type: "percentage" | "fixed" | "free_month"
  discount_value: number
  applicable_to: "all_users" | "new_users" | "loyal_users" | "specific_plan"
  plan_id: string | null
  auto_apply: boolean
  promo_code: string | null
  status: boolean
}
export type Cotizacion = { plan: string; list_price: number; price: number; months: number; promotion: string | null }
export type Metodo = "saldo" | "efectivo" | "qr" | "tarjeta" | "transferencia"
export type Pago = {
  id: string
  member_id: string | null
  name: string
  category: "membership" | "product" | "event" | "topup" | "withdrawal"
  concept: string
  amount: number
  method: Metodo
  status: "completed" | "pending" | "refunded" | "cancelled"
  registered_by: string
  timestamp: string
}
export type Pagina<T> = { items: T[]; total: number; page: number; pages: number }
export type Acceso = {
  id: string
  name: string
  nfc_id: string | null
  timestamp: string
  status: "granted" | "denied"
  kind: "entry" | "exit" | null
  reason: Motivo | null
  device_type: "card" | "manual"
}
export type Motivo = "unknown_card" | "suspended" | "no_membership" | "expired"
export type Alerta = { id: string; name: string; type: Motivo; nfc_id: string | null; timestamp: string; resolved_by: string | null }
export type Paso = {
  access_granted: boolean
  name: string
  kind?: "entry" | "exit"
  reason?: Motivo
  plan?: string
  end_date?: string | null
  minutes?: number
  repeated?: boolean
}
export type Panel = {
  start: string
  end: string
  active_members: number
  inside: number
  revenue: number | null
  pending_payments: number
  today_visits: number
  open_alerts: number
  activity: { day: string; total: number }[]
  recent: { id: string; name: string; plan: string; entry: string; exit: string | null }[]
}
export type Mes = { month: string; members: number; new_members: number; revenue: number; visits: number; avg_attendance: number }
export type Dia = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday"
export const DIAS: Dia[] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
export type SesionClase = { day: Dia; start_time: string; end_time: string }
export type Clase = {
  id: string
  name: string
  description: string
  instructor: string
  capacity: number
  location: string
  status: boolean
  sessions: SesionClase[]
}
export type Turno = {
  class_id: string
  name: string
  instructor: string
  location: string
  date: string
  start_time: string
  end_time: string
  capacity: number
  taken: number
  reservation_id: string | null
  started: boolean
}
export type Evento = {
  id: string
  name: string
  description: string
  organizer: string
  start_time: string
  end_time: string
  capacity: number
  location: string
  event_type: string
  price: number
  status: boolean
  taken: number
  reservation_id: string | null
  started: boolean
}
export type Reserva = {
  id: string
  member_id: string
  member_name: string
  class_id: string | null
  event_id: string | null
  name: string
  location: string
  reservation_date: string
  start_time: string
  status: "paying" | "active" | "completed" | "cancelled"
  paid: number
}
export type Persona = {
  id: string
  name: string
  role: "trainer" | "receptionist" | "manager" | "maintenance"
  schedule: string
  access_level: "full" | "standard" | "limited"
  email: string | null
}
export type Servicio = "weights" | "cardio" | "groupClasses" | "personalTraining"
export type Gimnasio = {
  id: string
  name: string
  address: string
  phone: string
  opening_hours: string
  services_offered: Servicio[]
  capacity: number
  social_media: string
}
export type Proveedor = {
  id: string
  name: string
  contact_email: string
  phone: string
  address: string
  payment_terms: string
  status: "activo" | "inactivo" | "suspendido"
  products: string[]
}
export type Categoria = "suplementos" | "ropa" | "equipo" | "accesorios" | "bebidas" | "otros"
export type Producto = {
  id: string
  name: string
  sku: string
  category: Categoria
  description: string
  purchase_price: number
  sale_price: number
  profit_margin: number
  current_stock: number
  min_stock: number
  low_stock: boolean
  expiration_date: string | null
  supplier_id: string
  barcode: string | null
  status: "activo" | "descontinuado"
  image: string | null
}
export type Movimiento = {
  id: string
  product: string
  movement_type: "entrada" | "salida" | "ajuste" | "devolucion"
  quantity: number
  stock_after: number
  reason: string
  supplier: string | null
  unit_cost: number | null
  responsible: string
  movement_date: string
}
export type Venta = {
  id: string
  client_name: string
  payment_method: Metodo
  total_amount: number
  status: "pendiente" | "completada" | "cancelada" | "devuelta"
  seller: string
  sale_date: string
  items: { product_id: string; name: string; quantity: number; unit_price: number }[]
}
