import { useState } from 'react';
import { alertsOn, disableAlerts, enableAlerts, scheduleAlert, supported } from '../lib/restAlerts';
import { restTimer } from '../lib/timer';

export function RestNotifications() {
  const [active, setActive] = useState(alertsOn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function change(test: boolean) {
    setBusy(true);
    setMessage('');
    try {
      if (test) {
        if (restTimer.get().endAt) throw Error('Aguarde o fim do descanso para testar.');
        await scheduleAlert(Date.now() + 10000, 'Tudo certo! Os avisos de descanso estão funcionando.', true);
        setMessage('Teste agendado. Bloqueie o iPhone agora e aguarde 10 segundos.');
      } else if (active) {
        await disableAlerts();
        setMessage('Notificações desativadas neste aparelho.');
      } else {
        await enableAlerts();
        setMessage('Ativado. Toque em Testar para conferir com a tela bloqueada.');
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Não foi possível configurar as notificações.');
    } finally {
      setActive(alertsOn());
      setBusy(false);
    }
  }
  return <div className="p-4">
    <div className="font-semibold">Notificações de descanso</div>
    <p className="mt-1 text-[13px] text-muted">
      {supported() ? 'Aviso na tela bloqueada com o nome do exercício. Requer internet. Até 4min30 por descanso. O último aviso agendado na conta substitui o anterior.'
        : 'Use o app instalado na tela de início do iPhone com iOS 16.4 ou mais recente e uma conta conectada.'}
    </p>
    {supported() && <div className="mt-3 flex gap-2">
      <button type="button" disabled={busy} className="rounded-btn bg-elevated min-h-11 px-3 font-semibold text-brand-text" onClick={() => change(false)}>
        {active ? 'Desativar' : 'Ativar notificações'}
      </button>
      {active && <button type="button" disabled={busy} className="rounded-btn bg-brand text-brand-on min-h-11 px-3 font-semibold" onClick={() => change(true)}>Testar em 10 s</button>}
    </div>}
    <div role="status" className="mt-2 text-[14px]">{busy ? 'Aguarde…' : message}</div>
  </div>;
}
