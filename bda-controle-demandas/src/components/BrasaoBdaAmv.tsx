import React from 'react';
import type { DemandPriority, DemandStatus, DemandType } from '../../shared/types';
import type { DeadlineEvaluation } from '../../shared/deadlines';

export const AsseJurLogo: React.FC<{ size?: number }> = ({ size = 44 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 100 100"
    aria-label="Asse Jur"
  >
    <circle cx="50" cy="50" r="46" fill="#556b2f" stroke="#ffffff" strokeWidth="2.5" />
    <text
      x="50"
      y="42"
      textAnchor="middle"
      fill="#ffffff"
      fontSize="16"
      fontWeight="700"
      fontFamily="Segoe UI, Arial, sans-serif"
    >
      ASSE
    </text>
    <text
      x="50"
      y="62"
      textAnchor="middle"
      fill="#ffffff"
      fontSize="16"
      fontWeight="700"
      fontFamily="Segoe UI, Arial, sans-serif"
    >
      JUR
    </text>
  </svg>
);
export const BrasaoBdaAmv: React.FC<{ size?: number }> = ({ size = 44 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 100 100"
    aria-label="Brasão Brigada de Infantaria Aeromóvel"
  >
    <circle cx="50" cy="50" r="46" fill="#ffffff" stroke="#556b2f" strokeWidth="2.5" />
    <path d="M22 24 L78 24 L78 14 Q50 8 22 14 Z" fill="#1d6fa5" />
    <text
      x="50"
      y="20.5"
      textAnchor="middle"
      fill="#ffffff"
      fontSize="7.2"
      fontWeight="700"
      fontFamily="Segoe UI, Arial, sans-serif"
    >
      BDA INF AMV
    </text>
    <polygon
      points="50,27 72,49 50,76 28,49"
      fill="#f97316"
      stroke="#ca8a04"
      strokeWidth="2.5"
    />
    <polygon points="50,33 65,49 50,69 35,49" fill="#ffffff" />
    {/* Asas e fuzis estilizados */}
    <path d="M36 47 Q50 38 64 47 L59 51 Q50 45 41 51 Z" fill="#ca8a04" />
    <line x1="40" y1="60" x2="60" y2="43" stroke="#b45309" strokeWidth="2.6" strokeLinecap="round" />
    <line x1="60" y1="60" x2="40" y2="43" stroke="#b45309" strokeWidth="2.6" strokeLinecap="round" />
    <text
      x="50"
      y="88"
      textAnchor="middle"
      fill="#374151"
      fontSize="5.8"
      fontWeight="700"
      fontFamily="Segoe UI, Arial, sans-serif"
    >
      FORNOVO DI TARO
    </text>
  </svg>
);

export const TipoBadge: React.FC<{ tipo: DemandType }> = ({ tipo }) => (
  <span className={`badge ${tipo === 'Jurídica' ? 'badge-juridica' : 'badge-administrativa'}`}>
    {tipo}
  </span>
);

export const StatusBadge: React.FC<{ status: DemandStatus }> = ({ status }) => {
  const map: Record<DemandStatus, string> = {
    Nova: 'badge-status-nova',
    'Em análise': 'badge-status-analise',
    'Aguardando minuta': 'badge-status-aguardando',
    'Em revisão': 'badge-status-revisao',
    Respondida: 'badge-status-respondida',
    Concluída: 'badge-status-concluida',
    Arquivada: 'badge-status-arquivada',
  };
  return <span className={`badge ${map[status]}`}>{status}</span>;
};

export const PriorityBadge: React.FC<{ prioridade: DemandPriority }> = ({ prioridade }) => {
  const map: Record<DemandPriority, string> = {
    Urgente: 'badge-prio-urgente',
    Alta: 'badge-prio-alta',
    Média: 'badge-prio-media',
    Baixa: 'badge-prio-baixa',
  };
  return <span className={`badge ${map[prioridade]}`}>{prioridade}</span>;
};

export const DeadlineBadge: React.FC<{ evaluation: DeadlineEvaluation }> = ({ evaluation }) => (
  <span className={`badge badge-deadline-${evaluation.urgency}`}>{evaluation.labelFatal}</span>
);
