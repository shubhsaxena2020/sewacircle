from pathlib import Path

p = Path('frontend/src/Console.tsx')
s = p.read_text(encoding='utf-8')
s = s.replace("import { lazy, Suspense, useEffect, useMemo, useState }", "import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState }")
s = s.replace('export default function Console() {', 'function useConsoleModel() {', 1)
needle = '  return <div className="console-page page-shell">'
model_return = '''  return {
    t, lang, reducedMotion, step, setStep, tasks, volunteers, taskId, brief, setBrief,
    extraction, roles, setRoles, options, setOptions, all, roster, busy, error, setError,
    notes, setNotes, hours, setHours, cards, ledger, verification, report, dropout,
    whyId, setWhyId, counter, copied, setCopied, fix, setFix, site, task, candidates,
    chooseTask, extract, build, doDrop, askWhy, draft, decide, refreshLedger, verify,
    exportCard, loadEval, goEvidence, updateRole, canGo,
  }
}

type ConsoleModel = ReturnType<typeof useConsoleModel>
const ConsoleContext = createContext<ConsoleModel | null>(null)
function useConsoleView() {
  const view = useContext(ConsoleContext)
  if (!view) throw new Error('Console view is outside its provider')
  return view
}

export default function Console() {
  const view = useConsoleModel()
  const { t, reducedMotion, step, setStep, roles, roster, all, options, setOptions,
    busy, dropout, doDrop, candidates, whyId, setWhyId, askWhy, counter, copied,
    setCopied, goEvidence, task, error, setError, canGo, build } = view
  return <ConsoleContext.Provider value={view}><div className="console-page page-shell">'''
s = s.replace(needle, model_return, 1)
s = s.replace('  </div>\n}\n\nfunction CrewView', '  </div></ConsoleContext.Provider>\n}\n\nfunction CrewView', 1)
definitions = []
name_map = {
    'task': ('TaskStep', 't, lang, tasks, taskId, chooseTask, site, brief, setBrief, busy, extract, setRoles, setStep'),
    'roles': ('RolesStep', 't, lang, extraction, roles, setRoles, updateRole, build, busy'),
    'evidence': ('EvidenceStep', 't, lang, roster, notes, setNotes, hours, setHours, busy, draft, cards, task, volunteers, decide, fix, setFix, exportCard, setStep'),
    'ledger': ('LedgerStep', 't, lang, verification, verify, ledger'),
    'evaluation': ('EvaluationStep', 't, report, loadEval, busy'),
}
lines = s.splitlines()
for index, line in enumerate(lines):
    for key, (component, names) in name_map.items():
        marker = "{step==='" + key + "' && "
        if marker in line:
            start = line.index(marker)
            jsx = line[start + len(marker):-1]
            definitions.append(f'function {component}() {{\n  const {{ {names} }} = useConsoleView()\n  return {jsx}\n}}\n')
            lines[index] = line[:start] + '{step===\'' + key + '\' && <' + component + '/>}'
            break
s = '\n'.join(lines) + '\n'
s = s.replace('function CrewView', '\n'.join(definitions) + '\nfunction CrewView', 1)
p.write_text(s, encoding='utf-8')
