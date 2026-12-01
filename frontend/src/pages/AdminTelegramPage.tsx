import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Send,
  RefreshCw,
  Users,
  CheckCircle,
  XCircle,
  Clock,
  Image as ImageIcon,
  Link2,
  Copy,
  ExternalLink,
  Ban,
  RotateCcw,
  AlertTriangle,
  CalendarClock,
  Trash2,
} from 'lucide-react';
import AdminLayout from '../components/admin/AdminLayout';
import {
  getTelegramStatus,
  getTelegramPosts,
  createTelegramPost,
  cancelTelegramPost,
  retryTelegramPost,
  type TelegramStatus,
  type TelegramPost,
} from '../services/admin.api';

const CAPTION_MAX = 1024;
const TEXT_MAX = 4096;

function TelegramIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
    </svg>
  );
}

function errorMessage(err: any, fallback: string) {
  return err?.response?.data?.error || err?.message || fallback;
}

function formatDate(iso: string | null) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** Valor para <input type="datetime-local"> en hora local, X minutos desde ahora. */
function localDateTimeValue(minutesFromNow: number) {
  const d = new Date(Date.now() + minutesFromNow * 60_000);
  d.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const STATUS_LABEL: Record<TelegramPost['status'], { label: string; className: string; Icon: typeof Clock }> = {
  scheduled: { label: 'Programada', className: 'bg-blue-900/40 text-blue-300 border-blue-700', Icon: CalendarClock },
  sending: { label: 'Enviando…', className: 'bg-yellow-900/40 text-yellow-300 border-yellow-700', Icon: Clock },
  sent: { label: 'Publicada', className: 'bg-green-900/40 text-green-300 border-green-700', Icon: CheckCircle },
  failed: { label: 'Falló', className: 'bg-red-900/40 text-red-300 border-red-700', Icon: XCircle },
  cancelled: { label: 'Cancelada', className: 'bg-gray-800 text-gray-400 border-gray-700', Icon: Ban },
};

export default function AdminTelegramPage() {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [posts, setPosts] = useState<TelegramPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copied, setCopied] = useState(false);

  const [text, setText] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [withButton, setWithButton] = useState(true);
  const [buttonText, setButtonText] = useState('Ver anuncios');
  const [buttonUrl, setButtonUrl] = useState('https://www.caperucitas.com');
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [scheduledLocal, setScheduledLocal] = useState(localDateTimeValue(60));

  const loadAll = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([getTelegramStatus(), getTelegramPosts()]);
      setStatus(s);
      setPosts(p);
    } catch (err: any) {
      setError(errorMessage(err, 'No se pudo cargar la información de Telegram'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Refrescar el historial mientras haya algo programado o enviándose
  useEffect(() => {
    if (!posts.some((p) => p.status === 'scheduled' || p.status === 'sending')) return;
    const t = setInterval(() => {
      getTelegramPosts().then(setPosts).catch(() => {});
    }, 30_000);
    return () => clearInterval(t);
  }, [posts]);

  useEffect(() => {
    if (!image) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(image);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const maxLen = image ? CAPTION_MAX : TEXT_MAX;
  const tooLong = text.length > maxLen;
  const scheduledDate = useMemo(() => (scheduledLocal ? new Date(scheduledLocal) : null), [scheduledLocal]);
  const scheduleInPast = mode === 'schedule' && (!scheduledDate || scheduledDate.getTime() < Date.now() + 60_000);
  const buttonIncomplete = withButton && (!buttonText.trim() || !buttonUrl.trim().startsWith('https://'));
  const canSubmit =
    !!status?.connected && !isSending && (text.trim() || image) && !tooLong && !scheduleInPast && !buttonIncomplete;

  const handleImage = (file: File | undefined) => {
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('La imagen debe ser JPG, PNG o WEBP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('La imagen pesa demasiado (máximo 8 MB).');
      return;
    }
    setImage(file);
  };

  const resetForm = () => {
    setText('');
    setImage(null);
    setMode('now');
    setScheduledLocal(localDateTimeValue(60));
  };

  const handleSubmit = async () => {
    setError('');
    setSuccess('');
    if (!canSubmit) return;

    const subs = status?.subscribers;
    const confirmMsg =
      mode === 'now'
        ? `Se publicará AHORA en el canal${subs !== undefined ? ` para ${subs} suscriptores` : ''}. ¿Continuar?`
        : `Se publicará el ${formatDate(scheduledDate!.toISOString())}. ¿Programar?`;
    if (!window.confirm(confirmMsg)) return;

    setIsSending(true);
    try {
      const post = await createTelegramPost({
        text: text.trim(),
        image,
        buttonText: withButton ? buttonText.trim() : '',
        buttonUrl: withButton ? buttonUrl.trim() : '',
        scheduledAt: mode === 'schedule' && scheduledDate ? scheduledDate.toISOString() : null,
      });
      if (post.status === 'failed') {
        setError(post.error || 'Telegram no aceptó la publicación.');
      } else {
        setSuccess(post.status === 'sent' ? '¡Promoción publicada en el canal!' : 'Promoción programada.');
        resetForm();
      }
      await loadAll();
    } catch (err: any) {
      setError(errorMessage(err, 'No se pudo publicar la promoción'));
    } finally {
      setIsSending(false);
    }
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm('¿Cancelar esta promoción programada?')) return;
    try {
      await cancelTelegramPost(id);
      await loadAll();
    } catch (err: any) {
      setError(errorMessage(err, 'No se pudo cancelar'));
    }
  };

  const handleRetry = async (id: string) => {
    if (!window.confirm('Se volverá a intentar publicar ahora. ¿Continuar?')) return;
    try {
      const post = await retryTelegramPost(id);
      if (post.status === 'failed') setError(post.error || 'Volvió a fallar.');
      else setSuccess('Promoción publicada.');
      await loadAll();
    } catch (err: any) {
      setError(errorMessage(err, 'No se pudo reintentar'));
    }
  };

  const copyInvite = async () => {
    if (!status?.inviteUrl) return;
    try {
      await navigator.clipboard.writeText(status.inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* el navegador no permite copiar */
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-sky-600/30 border-t-sky-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AdminLayout
      title="Telegram"
      subtitle="Publica promociones en el canal de Telegram de Caperucitas"
      icon={<TelegramIcon className="w-7 h-7 text-sky-400" />}
      actions={
        <button
          onClick={() => {
            setIsLoading(true);
            loadAll();
          }}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 text-sm"
        >
          <RefreshCw className="w-4 h-4" /> Actualizar
        </button>
      }
    >
      {error && (
        <div className="mb-6 rounded-xl border border-red-700 bg-red-900/20 p-4 text-red-300 text-sm flex items-start gap-2">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mb-6 rounded-xl border border-green-700 bg-green-900/20 p-4 text-green-300 text-sm flex items-start gap-2">
          <CheckCircle className="w-5 h-5 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Estado de la conexión */}
      <section className="mb-8 rounded-2xl border border-gray-800 bg-gray-900 p-6">
        {status?.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-sky-500/20 flex items-center justify-center">
                <TelegramIcon className="w-7 h-7 text-sky-400" />
              </div>
              <div>
                <p className="text-white font-bold text-lg flex items-center gap-2">
                  {status.channelTitle || 'Canal de Telegram'}
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-green-900/50 text-green-300 border border-green-700">
                    Conectado
                  </span>
                </p>
                <p className="text-gray-400 text-sm">
                  {status.channelUsername ? `@${status.channelUsername} · ` : ''}publica el bot @{status.botUsername}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-6">
              <div className="text-center">
                <p className="text-3xl font-black text-white flex items-center gap-2">
                  <Users className="w-6 h-6 text-sky-400" />
                  {status.subscribers ?? '—'}
                </p>
                <p className="text-gray-500 text-xs">suscriptores</p>
              </div>
              {status.inviteUrl && (
                <button
                  onClick={copyInvite}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold"
                >
                  <Copy className="w-4 h-4" /> {copied ? '¡Copiado!' : 'Copiar enlace del canal'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <p className="text-white font-bold text-lg flex items-center gap-2 mb-2">
              <XCircle className="w-5 h-5 text-red-400" /> Telegram no está conectado
            </p>
            {status?.problem && <p className="text-red-300 text-sm mb-4">{status.problem}</p>}
            <ol className="list-decimal list-inside space-y-2 text-gray-300 text-sm">
              <li>
                En Telegram, abre <b>@BotFather</b>, escribe <code className="text-sky-300">/newbot</code> y sigue los pasos. Al
                final te da una clave (el «token»).
              </li>
              <li>
                Crea un <b>canal público</b> (por ejemplo, «Caperucitas Novedades») y ponle un nombre de enlace, como{' '}
                <code className="text-sky-300">caperucitas_novedades</code>.
              </li>
              <li>
                En el canal: <b>Administradores → Añadir administrador</b>, busca tu bot y dale permiso para publicar.
              </li>
              <li>
                En Railway (servicio del backend → Variables) añade{' '}
                <code className="text-sky-300">TELEGRAM_BOT_TOKEN</code> con el token y{' '}
                <code className="text-sky-300">TELEGRAM_CHANNEL_ID</code> con <code className="text-sky-300">@nombre_del_canal</code>.
              </li>
              <li>Cuando Railway se reinicie, pulsa «Actualizar» aquí arriba.</li>
            </ol>
          </div>
        )}
      </section>

      <div className="grid lg:grid-cols-2 gap-8">
        {/* Crear promoción */}
        <section className="rounded-2xl border border-gray-800 bg-gray-900 p-6 space-y-5">
          <h2 className="text-white font-bold text-lg flex items-center gap-2">
            <Send className="w-5 h-5 text-sky-400" /> Nueva promoción
          </h2>

          <div>
            <label className="block text-gray-300 text-sm font-semibold mb-2">Texto</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={7}
              placeholder="Ej.: 🔥 Esta semana, anuncios destacados al 50 %. ¡Entra y descubre las novedades de tu ciudad!"
              className="w-full rounded-lg bg-gray-950 border border-gray-700 focus:border-sky-500 outline-none text-white p-3 text-sm"
            />
            <p className={`text-xs mt-1 text-right ${tooLong ? 'text-red-400' : 'text-gray-500'}`}>
              {text.length} / {maxLen}
              {image ? ' (con imagen el límite es menor)' : ''}
            </p>
          </div>

          <div>
            <label className="block text-gray-300 text-sm font-semibold mb-2">Imagen (opcional)</label>
            {imagePreview ? (
              <div className="flex items-center gap-3">
                <img src={imagePreview} alt="" className="w-24 h-24 object-cover rounded-lg border border-gray-700" />
                <button
                  onClick={() => setImage(null)}
                  className="flex items-center gap-1 text-sm text-red-300 hover:text-red-200"
                >
                  <Trash2 className="w-4 h-4" /> Quitar
                </button>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 cursor-pointer rounded-lg border-2 border-dashed border-gray-700 hover:border-sky-600 p-4 text-gray-400 text-sm">
                <ImageIcon className="w-5 h-5" /> Elegir imagen (JPG, PNG o WEBP, máx. 8 MB)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleImage(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <p className="text-gray-500 text-xs mt-1">
              Evita desnudos o imágenes explícitas: así el canal no recibe denuncias ni se oculta en iPhone.
            </p>
          </div>

          <div>
            <label className="flex items-center gap-2 text-gray-300 text-sm font-semibold mb-2 cursor-pointer">
              <input type="checkbox" checked={withButton} onChange={(e) => setWithButton(e.target.checked)} />
              <Link2 className="w-4 h-4" /> Añadir botón con enlace
            </label>
            {withButton && (
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  value={buttonText}
                  onChange={(e) => setButtonText(e.target.value)}
                  maxLength={60}
                  placeholder="Texto del botón"
                  className="rounded-lg bg-gray-950 border border-gray-700 focus:border-sky-500 outline-none text-white p-2.5 text-sm"
                />
                <input
                  value={buttonUrl}
                  onChange={(e) => setButtonUrl(e.target.value)}
                  placeholder="https://www.caperucitas.com/…"
                  className="rounded-lg bg-gray-950 border border-gray-700 focus:border-sky-500 outline-none text-white p-2.5 text-sm"
                />
              </div>
            )}
            {buttonIncomplete && (
              <p className="text-amber-400 text-xs mt-1">Rellena el texto y un enlace que empiece por https://</p>
            )}
          </div>

          <div>
            <label className="block text-gray-300 text-sm font-semibold mb-2">¿Cuándo?</label>
            <div className="flex flex-wrap gap-3 items-center">
              <button
                type="button"
                onClick={() => setMode('now')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                  mode === 'now' ? 'bg-sky-600 border-sky-500 text-white' : 'bg-gray-950 border-gray-700 text-gray-300'
                }`}
              >
                Ahora
              </button>
              <button
                type="button"
                onClick={() => setMode('schedule')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                  mode === 'schedule' ? 'bg-sky-600 border-sky-500 text-white' : 'bg-gray-950 border-gray-700 text-gray-300'
                }`}
              >
                Programar
              </button>
              {mode === 'schedule' && (
                <input
                  type="datetime-local"
                  value={scheduledLocal}
                  min={localDateTimeValue(2)}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="rounded-lg bg-gray-950 border border-gray-700 text-white p-2 text-sm [color-scheme:dark]"
                />
              )}
            </div>
            {scheduleInPast && <p className="text-amber-400 text-xs mt-1">Elige una fecha y hora futuras.</p>}
          </div>

          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSending ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : mode === 'now' ? (
              <Send className="w-5 h-5" />
            ) : (
              <CalendarClock className="w-5 h-5" />
            )}
            {mode === 'now' ? 'Publicar ahora' : 'Programar publicación'}
          </button>
          {!status?.connected && (
            <p className="text-gray-500 text-xs text-center">Conecta Telegram para poder publicar.</p>
          )}
        </section>

        {/* Vista previa */}
        <section className="rounded-2xl border border-gray-800 bg-[#0e1621] p-6">
          <h2 className="text-white font-bold text-lg mb-4">Vista previa</h2>
          <div className="max-w-sm">
            <div className="rounded-2xl overflow-hidden bg-[#182533] shadow-lg">
              {imagePreview && <img src={imagePreview} alt="" className="w-full max-h-80 object-cover" />}
              <div className="p-3">
                <p className="text-sky-300 text-sm font-semibold mb-1">{status?.channelTitle || 'Caperucitas'}</p>
                <p className="text-white text-sm whitespace-pre-wrap break-words">
                  {text || <span className="text-gray-500">Aquí aparecerá tu texto…</span>}
                </p>
                <p className="text-gray-500 text-[11px] text-right mt-1">
                  {mode === 'schedule' && scheduledDate ? formatDate(scheduledDate.toISOString()) : 'ahora'}
                </p>
              </div>
            </div>
            {withButton && buttonText && (
              <div className="mt-1 rounded-xl bg-[#2b5278]/60 text-white text-sm text-center py-2 font-medium">
                {buttonText}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Historial */}
      <section className="mt-8 rounded-2xl border border-gray-800 bg-gray-900 p-6">
        <h2 className="text-white font-bold text-lg mb-4 flex items-center gap-2">
          <Clock className="w-5 h-5 text-sky-400" /> Historial
        </h2>
        {posts.length === 0 ? (
          <p className="text-gray-500 text-sm">Todavía no hay promociones.</p>
        ) : (
          <ul className="divide-y divide-gray-800">
            {posts.map((p) => {
              const s = STATUS_LABEL[p.status];
              const when = p.status === 'sent' ? p.sentAt : p.scheduledAt;
              return (
                <li key={p.id} className="py-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${s.className}`}>
                        <s.Icon className="w-3.5 h-3.5" /> {s.label}
                      </span>
                      <span className="text-gray-500 text-xs">{formatDate(when)}</span>
                      {p.hasImage && (
                        <span className="text-gray-500 text-xs flex items-center gap-1">
                          <ImageIcon className="w-3.5 h-3.5" /> con imagen
                        </span>
                      )}
                    </div>
                    <p className="text-gray-200 text-sm line-clamp-2 break-words">{p.text || '(solo imagen)'}</p>
                    {p.error && <p className="text-red-300 text-xs mt-1">{p.error}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {p.link && (
                      <a
                        href={p.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Ver
                      </a>
                    )}
                    {p.status === 'scheduled' && (
                      <button
                        onClick={() => handleCancel(p.id)}
                        className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200"
                      >
                        <Ban className="w-3.5 h-3.5" /> Cancelar
                      </button>
                    )}
                    {p.status === 'failed' && status?.connected && (
                      <button
                        onClick={() => handleRetry(p.id)}
                        className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reintentar
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </AdminLayout>
  );
}
