// Telas que ainda serão construídas (cada uma na sua fase).
export function Soon({ label, fase }: { label: string; fase: string }) {
  return (
    <section className="page">
      <h1>{label}</h1>
      <p className="muted">Esta tela será construída na {fase}. Enquanto isso, a versão atual continua em brunnomaciell2013.github.io/xadrez.</p>
    </section>
  );
}
