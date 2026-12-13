import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import api from '@/services/api';

interface Car {
  id: number;
  brand?: string;
  model?: string;
  plate_number?: string;
}
interface Service {
  id: number;
  name: string;
  price: string | number;
  duration_minutes: number;
  is_active?: boolean;
}
interface Slot {
  start: string;
  end: string;
  free_bays: number;
  base_price: string;
  price: string;
  discount_percent: string;
  rule_name: string | null;
}

// Відповідь може бути масивом або обгорткою { data } / { items }
function toList<T>(d: unknown): T[] {
  if (Array.isArray(d)) return d as T[];
  const o = d as { data?: T[]; items?: T[] } | null;
  return o?.data ?? o?.items ?? [];
}

// Сервер вимагає час із часовим поясом; якщо його немає, додаємо за локальним часом
function withOffset(iso: string): string {
  return /(Z|[+-]\d{2}:\d{2})$/.test(iso) ? iso : new Date(iso).toISOString();
}

const money = (v: string | number) =>
  new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH', maximumFractionDigits: 0 }).format(Number(v));

const time = (iso: string) =>
  new Date(withOffset(iso)).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });

const tomorrow = () => new Date(Date.now() + 864e5).toISOString().slice(0, 10);

export default function BookingPage() {
  const qc = useQueryClient();
  const [date, setDate] = useState(tomorrow());
  const [carId, setCarId] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [slotStart, setSlotStart] = useState<string | null>(null);

  const cars = useQuery({
    queryKey: ['cars'],
    queryFn: async () => toList<Car>((await api.get('/cars')).data),
  });
  const services = useQuery({
    queryKey: ['services', 'all'],
    queryFn: async () => toList<Service>((await api.get('/services')).data),
  });

  const slots = useQuery({
    queryKey: ['availability', date, selected],
    enabled: selected.length > 0 && date !== '',
    queryFn: async () => {
      const { data } = await api.get<Slot[]>('/bookings/availability', {
        params: { date, service_ids: selected },
        paramsSerializer: { indexes: null }, // service_ids=1&service_ids=2, як чекає FastAPI
      });
      return data;
    },
  });

  const book = useMutation({
    mutationFn: async () => {
      await api.post('/bookings', {
        car_id: Number(carId),
        service_ids: selected,
        scheduled_at: withOffset(slotStart!),
      });
    },
    onSuccess: async () => {
      toast.success('Запис створено');
      setSlotStart(null);
      await qc.invalidateQueries({ queryKey: ['availability'] });
    },
    onError: (e) => {
      const msg = isAxiosError(e) ? e.response?.data?.error : undefined;
      toast.error(msg ?? 'Не вдалося створити запис');
    },
  });

  const toggleService = (id: number) => {
    setSlotStart(null);
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  const activeServices = (services.data ?? []).filter((s) => s.is_active !== false);
  const total = activeServices.filter((s) => selected.includes(s.id)).reduce((a, s) => a + Number(s.price), 0);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl font-bold">Запис на послугу</h1>

      <section className="space-y-2 rounded-lg bg-white p-5 shadow dark:bg-gray-900">
        <h2 className="font-semibold">1. Автомобіль</h2>
        {cars.data?.length === 0 && <p className="text-sm text-gray-500">Спершу додайте автомобіль у розділі «Мої автомобілі».</p>}
        <select
          value={carId}
          onChange={(e) => setCarId(e.target.value)}
          className="w-full rounded border border-gray-300 px-3 py-2 dark:border-gray-600 dark:bg-gray-800"
        >
          <option value="">Оберіть автомобіль</option>
          {cars.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.brand} {c.model} {c.plate_number}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-2 rounded-lg bg-white p-5 shadow dark:bg-gray-900">
        <h2 className="font-semibold">2. Послуги</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {activeServices.map((s) => (
            <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded border p-2 dark:border-gray-700">
              <input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggleService(s.id)} />
              <span className="flex-1">{s.name}</span>
              <span className="text-sm text-gray-500">
                {s.duration_minutes} хв · {money(s.price)}
              </span>
            </label>
          ))}
        </div>
        {selected.length > 0 && <p className="text-sm">Орієнтовна вартість без знижок: <b>{money(total)}</b></p>}
      </section>

      <section className="space-y-3 rounded-lg bg-white p-5 shadow dark:bg-gray-900">
        <h2 className="font-semibold">3. Дата й час</h2>
        <input
          type="date"
          value={date}
          min={new Date().toISOString().slice(0, 10)}
          onChange={(e) => {
            setDate(e.target.value);
            setSlotStart(null);
          }}
          className="rounded border border-gray-300 px-3 py-2 dark:border-gray-600 dark:bg-gray-800"
        />
        {selected.length === 0 && <p className="text-sm text-gray-500">Оберіть хоча б одну послугу, щоб побачити вільні слоти.</p>}
        {slots.isPending && selected.length > 0 && <p>Завантаження слотів…</p>}
        {slots.data?.length === 0 && <p className="text-sm text-gray-500">На цю дату вільних слотів немає.</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {slots.data?.map((s) => {
            const discounted = Number(s.discount_percent) > 0;
            const active = slotStart === s.start;
            return (
              <button
                key={s.start}
                type="button"
                disabled={s.free_bays === 0}
                onClick={() => setSlotStart(s.start)}
                className={`rounded border p-3 text-left transition-colors disabled:opacity-40 dark:border-gray-700 ${
                  active ? 'border-primary-600 bg-primary-50 dark:bg-gray-800' : 'hover:border-primary-500'
                }`}
              >
                <span className="block font-semibold">{time(s.start)}–{time(s.end)}</span>
                <span className="block text-sm">
                  {discounted && <s className="mr-1 text-gray-400">{money(s.base_price)}</s>}
                  {money(s.price)}
                </span>
                {discounted && (
                  <span className="mt-1 inline-block rounded-full bg-green-100 px-2 text-xs text-green-700">
                    −{Number(s.discount_percent)}% {s.rule_name}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <button
        type="button"
        disabled={!carId || !slotStart || book.isPending}
        onClick={() => book.mutate()}
        className="rounded bg-primary-600 px-6 py-3 font-medium text-white hover:bg-primary-700 disabled:opacity-50"
      >
        {book.isPending ? 'Створення…' : 'Записатися'}
      </button>
    </div>
  );
}
