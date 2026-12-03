import {useEffect, useId} from 'react';
import type {CSSProperties, ReactNode} from 'react';

const contents = new Map<string, ReactNode>();

/** Conteúdo registrado para uma dica rica; o `TooltipLayer` lê daqui na mesma camada da dica de texto. */
export function richTipContent(key: string): ReactNode | null {
  return contents.get(key) ?? null;
}

export interface RichTipProps {
  content: ReactNode;
  /** Nome acessível do balão (a frase que resume a dica). */
  label: string;
  /** `false` quando o filho já é interativo (botão, link) ou está dentro de um. */
  focusable?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Marca o filho com uma dica rica em React. O balão continua sendo o do `TooltipLayer`: mesmo atraso,
 * portal, posição, Esc, rolagem e foco. A dica dentro da dica não é interativa.
 */
export function RichTip({content, label, focusable = true, className, style, children}: RichTipProps) {
  const key = useId();
  useEffect(() => {
    contents.set(key, content);
    return () => {
      contents.delete(key);
    };
  }, [key, content]);

  return (
    <span className={className} style={style} data-rich-tip={key} data-rich-tip-label={label} tabIndex={focusable ? 0 : undefined}>
      {children}
    </span>
  );
}
