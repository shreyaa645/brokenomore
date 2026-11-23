import {
  PartyPopper,
  ReceiptText,
  ShoppingBag,
  ShoppingBasket,
  TrainFront,
  Utensils,
  Wallet,
} from 'lucide-react';
import type { CardIconKey } from '../types';

interface CardIconProps {
  icon: CardIconKey;
  className?: string;
}

export function CardIcon({ icon, className = 'w-4 h-4' }: CardIconProps) {
  switch (icon) {
    case 'groceries':
      return <ShoppingBasket className={className} aria-hidden="true" />;
    case 'food':
      return <Utensils className={className} aria-hidden="true" />;
    case 'travel':
      return <TrainFront className={className} aria-hidden="true" />;
    case 'shopping':
      return <ShoppingBag className={className} aria-hidden="true" />;
    case 'hangouts':
      return <PartyPopper className={className} aria-hidden="true" />;
    case 'bills':
      return <ReceiptText className={className} aria-hidden="true" />;
    default:
      return <Wallet className={className} aria-hidden="true" />;
  }
}
