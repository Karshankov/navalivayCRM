export const demoInviteLink = "https://example.invalid/invite/demo123";

export const demoCashback = {
  rate: "3%",
  balance: "24,50",
  nextRate: "5%",
  remaining: 75,
  progress: 70,
} as const;

type DemoReferral =
  | { name: string; tag?: "Новый"; stage: string; fill: string }
  | { name: string; tag: "5 BYN начислено"; stage?: never; fill?: never };

export const demoReferrals = {
  total: 7,
  newCount: 2,
  reward: "5 BYN",
  purchaseTarget: "10 покупок",
  friends: [
    { name: "Александр", tag: "Новый", stage: "Первые шаги", fill: "22%" },
    { name: "Мария", tag: "Новый", stage: "В ожидании старта", fill: "0%" },
    { name: "Дмитрий", stage: "Близко к начислению", fill: "65%" },
    { name: "Анастасия", stage: "В процессе", fill: "45%" },
    { name: "Иван", tag: "5 BYN начислено" },
    { name: "Максим", stage: "Осталось немного", fill: "88%" },
    { name: "Артём", tag: "5 BYN начислено" },
  ] satisfies DemoReferral[],
} as const;
