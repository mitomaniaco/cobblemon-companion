import type {ReactNode} from 'react';
import {Flask} from '@phosphor-icons/react';
import {Button} from '../ui';
import styles from './HelpWorkspace.module.css';

const STEPS: Array<{title: string; body: ReactNode}> = [
  {
    title: 'Imagens (opcional)',
    body: (
      <>
        Rode <code>npm run prepare:ui-assets</code> uma vez e reinicie o app para ver renders do Pokémon HOME e ícones. Sem isso, o app usa
        ícones neutros.
      </>
    ),
  },
  {
    title: 'Atualizar do save',
    body: 'Lê a equipe e o PC de um servidor ou mundo local configurado no Companion. Você escolhe o perfil em Captura.',
  },
  {title: 'Escolha um Pokémon', body: 'Cada Pokémon é identificado individualmente, mesmo quando a espécie se repete.'},
  {title: 'Planeje e calcule', body: 'Simule uma troca de golpe e veja o dano contra um alvo que você define.'},
  {title: 'Sem save por perto?', body: 'Abra a demonstração para conhecer cada tela com dados de exemplo.'},
];

export default function HelpWorkspace({onOpenDemo}: {onOpenDemo(): void}) {
  return (
    <section className={styles.help} aria-labelledby="help-title">
      <h2 id="help-title" tabIndex={-1}>
        Ajuda e diagnóstico
      </h2>
      <p className={styles.lead}>O Companion lê sua equipe e o PC do save local só quando você pede, e nunca grava no jogo.</p>

      <ol className={styles.steps}>
        {STEPS.map((step) => (
          <li key={step.title}>
            <div>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className={styles.side}>
        <div className={styles.demoCards}>
          <section className={`${styles.demo} ${styles.demoMain}`} aria-labelledby="demo-help-title">
            <div>
              <h3 id="demo-help-title">
                <Flask aria-hidden="true" weight="bold" />
                Demonstração
              </h3>
              <p>O app inteiro com dados de exemplo: guia, equipe, PC e dano. Sem save e sem gravar nada.</p>
            </div>
            <Button variant="secondary" onPress={onOpenDemo}>
              Abrir demonstração
            </Button>
          </section>
        </div>

        <section className={styles.block} aria-labelledby="limits-title">
          <h3 id="limits-title">Limites</h3>
          <ul>
            <li>Não edita o save, não move Pokémon e não equipa golpes.</li>
            <li>Aparência, apelido, HP atual e atributos totais não são capturados nem inventados.</li>
            <li>O cálculo usa o slot escolhido, um golpe aprendido e condições confirmadas por você.</li>
            <li>A ilustração representa a espécie na forma normal.</li>
            <li>
              Tipos, nomes e poder dos golpes vêm dos dados da espécie e do golpe (Showdown), não do indivíduo; formas alternativas aparecem
              sem tipo.
            </li>
          </ul>
        </section>
      </div>

      <section className={`${styles.block} ${styles.wide}`} aria-labelledby="artwork-credit-title">
        <h3 id="artwork-credit-title">Ilustrações</h3>
        <p>
          Renders do Pokémon HOME e sprites de itens: PokéAPI/sprites. Ícones de tipo: duiker101/pokemon-type-svg-icons. Ícones de
          categoria: Pokémon Showdown. Imagens © The Pokémon Company, preparadas só localmente; não distribua.
        </p>
      </section>
    </section>
  );
}
