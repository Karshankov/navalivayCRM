import {
  TagIcon,
  CubeIcon,
  PhotoIcon,
  HomeIcon,
  Cog6ToothIcon,
  ClipboardDocumentCheckIcon,
  TruckIcon,
  ArrowDownTrayIcon,
  BanknotesIcon,
  ArchiveBoxXMarkIcon,
  ArchiveBoxIcon,
  ReceiptPercentIcon,
  GiftIcon,
  SparklesIcon,
  StarIcon,
  IdentificationIcon,
  BellIcon
} from '@heroicons/vue/24/outline'

export const adminTabOptions = ['dashboard', 'products', 'categories', 'banners', 'reminders', 'settings'] as const

export type AdminTabId = typeof adminTabOptions[number]

export interface AdminTab {
  id: AdminTabId
  name: string
  icon: any
  description: string
}

export interface SidebarLink {
  id: string
  name: string
  description: string
  icon: any
  to: string
}

export const adminTabs: AdminTab[] = [
  { id: 'dashboard', name: 'Обзор', icon: HomeIcon, description: 'Сводная статистика' },
  { id: 'products', name: 'Товары', icon: CubeIcon, description: 'Каталог и остатки' },
  { id: 'categories', name: 'Категории', icon: TagIcon, description: 'Структура ассортимента' },
  { id: 'banners', name: 'Баннеры', icon: PhotoIcon, description: 'Промо и баннеры' },
  { id: 'reminders', name: 'Напоминания', icon: BellIcon, description: 'Автосообщения по расписанию' },
  { id: 'settings', name: 'Настройки', icon: Cog6ToothIcon, description: 'Параметры системы' }
]

export const crmLinks: SidebarLink[] = [
  {
    id: 'crm-orders',
    name: 'Заказы',
    description: 'Управление заказами',
    icon: ClipboardDocumentCheckIcon,
    to: '/admin/crm/orders'
  },
  { id: 'crm-delivery', name: 'Доставка', description: 'Настройки доставки', icon: TruckIcon, to: '/admin/crm/delivery' },
  {
    id: 'crm-employees',
    name: 'Сотрудники и зарплаты',
    description: 'Смены и показатели команды',
    icon: IdentificationIcon,
    to: '/admin/crm/employees'
  },
  {
    id: 'crm-reviews',
    name: 'Отзывы',
    description: 'Модерация и розыгрыш',
    icon: StarIcon,
    to: '/admin/crm/reviews'
  },
  {
    id: 'crm-procurements',
    name: 'Закупки',
    description: 'Поставки товаров',
    icon: ArrowDownTrayIcon,
    to: '/admin/crm/procurements'
  },
  {
    id: 'crm-finances',
    name: 'Финансы',
    description: 'Счета и транзакции',
    icon: BanknotesIcon,
    to: '/admin/crm/finances'
  },
  {
    id: 'crm-write-offs',
    name: 'Списания',
    description: 'Учёт списаний товаров',
    icon: ArchiveBoxXMarkIcon,
    to: '/admin/crm/write-offs'
  },
  {
    id: 'crm-pos-sales',
    name: 'Продажи касса',
    description: 'Продажи через кассу',
    icon: ReceiptPercentIcon,
    to: '/admin/crm/pos-sales'
  },
  {
    id: 'crm-cashback',
    name: 'Кешбек',
    description: 'Балансы, уровни и настройки кэшбэка',
    icon: BanknotesIcon,
    to: '/admin/crm/cashback'
  },

]
