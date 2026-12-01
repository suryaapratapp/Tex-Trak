/** The hospital someone last worked in, kept on this device only. */
export const rememberedHospital = (org: string) => { try { return localStorage.getItem(`qr-hospital:${org}`) ?? '' } catch { return '' } }
export const rememberHospital = (org: string, id: string) => { try { localStorage.setItem(`qr-hospital:${org}`, id) } catch { /* private window: the choice is just not kept */ } }
