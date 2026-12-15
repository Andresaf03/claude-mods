# claude-mods

Mods para [Claude Code](https://code.claude.com) que dejan, encima de la caja del prompt, un tablero limpio y alineado: qué hace Claude, qué sigue, cuánto llevas de tu plan y cuánto contexto ocupas, más un botón que convierte una idea corta en un prompt completo.

```
Agentes  ● Principal 17 tools   ● Explora el repo 3 tools ✓
Goal     Optimizar la Mac lenta y revisar el espacio en disco
Now      Diagnóstico: 8 GB de RAM con 8.1 GB de swap
Next     1  Reinicio el Mac ahora, ¿qué hago antes?
         2  Muéstrame los procesos huérfanos
         3  Explícame cómo desactivar BTLEServer   ·  0 ocultar

5h       ━━━━━━━━── 85% · 2h17m     7d ━━──────── 23% · sáb 02:00     $10.69
Contexto ━━━─────── 28% · 279k/1M

[Enhance] [Send]                                          [▾ Compactar]
```

Todas las filas comparten una columna de labels de ancho fijo, así quedan alineadas en la Terminal y en la app de escritorio (que usa letra proporcional).

Cuando quieras leer a Claude sin el tablero encima, **▾** lo baja un nivel y **▴** lo sube (ver [Compactar u ocultar el tablero](#compactar-u-ocultar-el-tablero)).

## Instalar

Necesitas Claude Code **2.1.287 o posterior** (`claude --version`).

En una sesión de Claude Code en la Terminal, un mod por línea (responde `y` para añadir el catálogo y elige el alcance **User**):

```
/plugin install usage-meter --marketplace Andresaf03/claude-mods
/plugin install context-mini --marketplace Andresaf03/claude-mods
/plugin install where-am-i --marketplace Andresaf03/claude-mods
/plugin install next-steps --marketplace Andresaf03/claude-mods
/plugin install mission-control --marketplace Andresaf03/claude-mods
/plugin install prompt-enhancer --marketplace Andresaf03/claude-mods
```

Desde una shell:

```bash
claude plugin install usage-meter --marketplace Andresaf03/claude-mods
```

En la app de escritorio, donde `/plugin` no existe: **+** junto a la caja del prompt → **Plugins** → **Add marketplace** con `Andresaf03/claude-mods` → **Add plugin**.

Instalados con alcance User aparecen en todas tus sesiones nuevas, en la Terminal y en la pestaña Code de la app.

> Si ya tienes `usage-meter`, `mission-control`, `where-am-i` o `next-steps` del catálogo original de hamzafer, desinstálalos antes: estos son forks con el mismo nombre.

### Orden de las bandas (opcional)

Desde Claude Code 2.1.323 el propio Claude Code apila una fila por mod (y en la app deja un pequeño espacio entre ellas); estos mods las reordenan según este archivo. Para el orden del ejemplo, guárdalo en `~/.claude/claude-code-mods/bands.json` (de arriba abajo; el último queda pegado al prompt):

```json
{ "order": ["mission-control", "where-am-i", "next-steps", "usage-meter", "context-mini", "prompt-enhancer"] }
```

### Compactar u ocultar el tablero

La fila de `prompt-enhancer` tiene, a la derecha, los botones de nivel. Siguen visibles mientras Claude trabaja, así puedes bajar el tablero justo cuando quieres leer la respuesta.

| Nivel | Qué queda a la vista | Botones |
| --- | --- | --- |
| completo | todo, como en el ejemplo | **▾ Compactar** |
| compacto | Goal/Now (where-am-i), la barra 5h/7d (usage-meter) y la fila de botones | **▾ Ocultar** · **▴ Todo** |
| oculto | solo la fila de botones | **▴ Tablero** |

- También con `/tablero completo`, `/tablero compacto` u `/tablero oculto`. `/tablero` solo baja un nivel (de oculto vuelve a completo).
- Atajos tras `ctrl+x tab`: `b` baja, `v` sube.
- El nivel se recuerda entre sesiones. Solo oculta filas de estos 6 mods; las de otros plugins no se tocan.
- Necesita `prompt-enhancer` instalado. `/enhance off` esconde Enhance y Send, pero los botones de nivel se quedan.
- Expandido, la app de escritorio deja un hueco entre la fila de cada mod: lo dibuja la app, no los mods.
- Nunca hace scroll: si la ventana es baja y el tablero no cabe, se quitan primero las filas menos necesarias (Agentes, luego Contexto, Next, uso y Goal/Now). La fila de botones y las de otros plugins nunca se quitan.

## Los mods

| Mod | Qué hace | Cómo se usa | Costo |
| --- | --- | --- | --- |
| **usage-meter** | Uso de tu plan en barras: ventana de 5 h (con cuenta regresiva al reinicio) y de 7 días (con día y hora local del reinicio), y el costo de la sesión. Avisa al pasar 90 % | Automático | Nada |
| **context-mini** | Contexto usado / ventana y %, en una línea alineada con la barra de 5 h | `/contexto detalle` muestra el desglose (system prompt, tools, MCP, skills, mensajes y cuándo auto-compacta) · `/contexto` vuelve a mini · `/contexto off` | Nada |
| **mission-control** | El agente principal y sus subagentes con su estado (● amarillo corriendo, verde terminado, rojo falló) y cuántas tools usó cada uno | Automático durante el turno y 30 s después. `/mission` abre el mapa en vivo · `q` cierra | Solo al abrir `/mission` |
| **where-am-i** | Goal, Now y Tú (lo que Claude espera de ti) | Automático. `/where` resumen largo | 1-2 llamadas chicas a Haiku por turno |
| **next-steps** | 2-3 prompts siguientes sugeridos, uno por fila | En la caja vacía: `1` `2` `3` lo escribe, `0` lo oculta. Idioma configurable (`language`, por defecto Spanish) | 1 llamada chica a Haiku por turno |
| **prompt-enhancer** | Convierte una idea corta en un prompt completo: tarea, skills que encajan, contexto del proyecto, decisiones a preguntarte y resultado esperado. **No lo envía**. También lleva los botones para compactar u ocultar el tablero | Escribe la idea → **Enhance** → revisa → **Send** o Enter. Atajo: `ctrl+x tab`, luego `e` / `s`. O `/enhance <idea>`. Ocultar Enhance y Send: `/enhance off`. Nivel del tablero: **▾** / **▴** o `/tablero` | Sonnet, solo al pulsar Enhance (modelo configurable) |

Para gastar lo mínimo de tu límite de 5 h, apaga primero `where-am-i` y `next-steps`: son los únicos que llaman al modelo en cada turno.

### Buenos compañeros del catálogo original

De [hamzafer/claude-code-mods](https://github.com/hamzafer/claude-code-mods): `secret-guard` (oculta API keys en lo que leen las tools), `blast-radius` (frena `rm -r` y force push mostrando qué borrarían) y `cache-clock` (vida de la caché del prompt bajo la status line).

## Prender, apagar, quitar

- **Terminal:** `/plugin` → **Installed** → muévete al mod → **Espacio** apaga/prende → **Enter → Uninstall** lo quita.
- **Cualquier shell** (sirve para la app): `claude plugin disable next-steps@mis-mods` · `claude plugin enable next-steps@mis-mods`.
- **Interruptores sin desinstalar:** `/contexto off`, `/enhance off`, `/tablero oculto`.

## Desarrollo

Cada mod vive en `mods/<mod>/`: `.claude-plugin/plugin.json`, `hooks/hooks.json` y el módulo `hooks/register.tsx`, más sus tests.

```bash
claude plugin validate mods/usage-meter
```

```bash
claude plugin test mods/usage-meter
```

Para trabajar sobre tu copia local: `claude plugin marketplace add <carpeta del repo>` y luego instala desde `mis-mods`; los cambios se cargan con `/reload-plugins` o en una sesión nueva.

## Créditos y licencia

MIT (ver `LICENSE`). `usage-meter`, `mission-control`, `where-am-i`, `next-steps` y la parte que mide el contexto de `context-mini` son forks de [hamzafer/claude-code-mods](https://github.com/hamzafer/claude-code-mods) (MIT, ver `LICENSE-claude-code-mods`): mismas lecturas, rediseñadas para que el tablero quede alineado y compacto. La idea viene de la guía "6 mods para Claude Code" de Toni Alcántara.
