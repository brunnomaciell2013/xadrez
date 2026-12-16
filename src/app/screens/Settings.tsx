// Tela CONFIGURAÇÕES — versão mínima da etapa 4F: tema, sons e "Seu nome" (usado no PGN exportado).
// Tudo fica guardado no aparelho e volta ao reabrir o app. O restante (motor, voz, backup) é da Fase 9.
import { useEffect, useState } from 'react';
import { Icon } from '../../modules/ui/index.ts';
import { NAME_MAX, DEFAULT_PLAYER, cleanPlayerName } from '../../modules/settings/index.ts';
import { THEME_LABEL, type ThemeChoice } from '../theme.ts';
import { loadSoundSetting, setSoundsEnabled, soundsEnabled, subscribeSounds } from '../sounds.ts';
import { getPlayerName, savePlayerName } from '../prefs.ts';

export function Settings({ theme, onTheme }: { theme: ThemeChoice; onTheme: (t: ThemeChoice) => void }) {
  const [sound, setSound] = useState(soundsEnabled);
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { void loadSoundSetting(); return subscribeSounds(() => setSound(soundsEnabled())); }, []);
  useEffect(() => { let alive = true; void getPlayerName().then((n) => { if (alive) { setName(n); setSavedName(n); } }); return () => { alive = false; }; }, []);

  async function saveName() {
    const r = await savePlayerName(name);
    setName(r.name); setSavedName(r.name);
    setMsg(!r.saved ? 'Não foi possível guardar no aparelho; o nome vale só enquanto o app estiver aberto.'
      : r.name ? `Nome guardado: nas partidas exportadas em PGN você aparece como “${r.name}”.` : `Nome apagado: nas partidas exportadas você aparece como “${DEFAULT_PLAYER}”.`);
  }

  const changed = savedName !== null && cleanPlayerName(name) !== savedName;

  return (
    <section className="page settings" data-testid="settings">
      <h1>Configurações</h1>
      <p className="muted">Guardadas neste aparelho. Mais opções (motor, voz e backup) chegam na Fase 9.</p>

      <div className="card setting">
        <h2>Tema</h2>
        <div className="seg" role="radiogroup" aria-label="Tema">
          {(['auto', 'claro', 'escuro'] as const).map((t) => (
            <button key={t} role="radio" aria-checked={theme === t} className={theme === t ? 'on' : ''} onClick={() => onTheme(t)} data-theme-choice={t}>
              {t === 'auto' ? 'Automático' : THEME_LABEL[t][0].toUpperCase() + THEME_LABEL[t].slice(1)}
            </button>
          ))}
        </div>
        <p className="sm muted">Automático segue o modo claro ou escuro do aparelho.</p>
      </div>

      <div className="card setting">
        <h2>Sons</h2>
        <button className="btn" onClick={() => void setSoundsEnabled(!sound)} aria-pressed={sound} data-testid="settings-sound">
          <Icon name={sound ? 'somOn' : 'somOff'} /> {sound ? 'Sons ligados' : 'Sons desligados'}
        </button>
        <p className="sm muted">Som de lance, captura e de pouco tempo no relógio. Desligados por padrão.</p>
      </div>

      <div className="card setting">
        <h2><label htmlFor="player-name">Seu nome</label></h2>
        <form className="name-row" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
          <input id="player-name" type="text" value={name} maxLength={NAME_MAX * 2} autoComplete="nickname" placeholder={DEFAULT_PLAYER}
            onChange={(e) => { setName(e.target.value); setMsg(null); }} data-testid="settings-name" />
          <button className="btn primary" type="submit" disabled={!changed} data-testid="settings-name-save">Guardar</button>
        </form>
        <p className="sm muted">Aparece no lugar de “{DEFAULT_PLAYER}” nas partidas exportadas em PGN (até {NAME_MAX} letras). Deixe vazio para usar “{DEFAULT_PLAYER}”.</p>
        {msg && <p className="sm notice" role="status" data-testid="settings-msg">{msg}</p>}
      </div>
    </section>
  );
}
