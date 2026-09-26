/** Si ya se vio la bienvenida (se eligió invitado o se creó la cuenta). Sin almacenamiento, se da por vista. */
const CLAVE = "bienvenida-vista";

export function bienvenidaVista(): boolean {
  try {
    return localStorage.getItem(CLAVE) === "1";
  } catch {
    return true;
  }
}

export function marcarBienvenidaVista(): void {
  try {
    localStorage.setItem(CLAVE, "1");
  } catch {
    // sin almacenamiento: la bienvenida no volverá a salir en esta visita igualmente
  }
}

export function olvidarBienvenida(): void {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    // nada que olvidar
  }
}
