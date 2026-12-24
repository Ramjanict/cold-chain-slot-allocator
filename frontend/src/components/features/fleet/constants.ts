import type { SelectOption } from '@/components/common-select';
import type { Truck } from '@/lib/types';

export const TRUCK_STATUS_OPTIONS: readonly SelectOption<Truck['status']>[] = [
  { value: 'ACTIVE', label: 'ACTIVE' },
  { value: 'DISRUPTED', label: 'DISRUPTED' },
  { value: 'MAINTENANCE', label: 'MAINTENANCE' },
  { value: 'INACTIVE', label: 'INACTIVE' },
];

export const TRUCK_PAGE_SIZE = 5;

export interface CompartmentDraft {
  key: string;
  label: string;
  zoneId: string;
  minTempC: string;
  maxTempC: string;
  palletCapacity: string;
}
