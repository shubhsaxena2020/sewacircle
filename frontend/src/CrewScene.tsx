import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, useGLTF } from '@react-three/drei'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { BufferGeometry, CircleGeometry, DoubleSide, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Shape, ShapeGeometry } from 'three'
import type { Group } from 'three'
import { useUi } from './ui-context'

const slots = Array.from({ length: 6 }, (_, i) => {
  const angle = i * Math.PI / 3 - Math.PI / 2
  return [4 * Math.cos(angle), 4 * Math.sin(angle)] as const
})

function Part({ name, color, position, rotation }: {
  name: string; color: string; position?: [number, number, number]; rotation?: [number, number, number]
}) {
  const { scene } = useGLTF(`/models/${name}.glb`)
  const model = useMemo(() => {
    const copy = scene.clone(true)
    copy.traverse(object => {
      if (object instanceof Mesh) {
        object.material = new MeshStandardMaterial({ color, metalness: .24, roughness: .46 })
        object.castShadow = true
        object.receiveShadow = true
      }
    })
    return copy
  }, [scene, color])
  return <primitive object={model} position={position} rotation={rotation}/>
}

function Tokens() {
  const { scene } = useGLTF('/models/volunteer_token.glb')
  const mesh = scene.getObjectByProperty('type', 'Mesh') as Mesh<BufferGeometry>
  const instances = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)
  const shoulders = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const material = useMemo(() => new MeshStandardMaterial({ color: '#84cfb9', metalness: .22, roughness: .4 }), [])
  const motifMaterial = useMemo(() => new MeshStandardMaterial({ color: '#236b63', roughness: .75, side: DoubleSide }), [])
  const headGeometry = useMemo(() => new CircleGeometry(.21, 20).translate(0, .36, 0), [])
  const shoulderGeometry = useMemo(() => {
    const shape = new Shape()
    shape.moveTo(-.55, -.35)
    shape.lineTo(-.42, -.08)
    shape.quadraticCurveTo(-.24, .07, 0, .07)
    shape.quadraticCurveTo(.24, .07, .42, -.08)
    shape.lineTo(.55, -.35)
    shape.closePath()
    return new ShapeGeometry(shape)
  }, [])
  useFrame(({ clock }) => {
    const current = instances.current
    if (!current || !heads.current || !shoulders.current) return
    const phase = (clock.elapsedTime % 9) / 9
    slots.forEach(([x, z], i) => {
      const arrival = i === 5 ? .7 : .08 + i * .105
      const t = Math.min(1, Math.max(0, (phase - arrival) / .14))
      const eased = 1 - (1 - t) ** 3
      const px = x + (1 - eased) * (4 + i * .3)
      const py = .31 + (1 - eased) * 1.4 + Math.sin(eased * Math.PI) * .45
      const pz = z + (1 - eased) * 2
      dummy.position.set(px, py, pz)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(Math.max(.001, eased))
      dummy.updateMatrix()
      current.setMatrixAt(i, dummy.matrix)
      dummy.position.y = py + .625 * eased
      dummy.rotation.x = -Math.PI / 2
      dummy.updateMatrix()
      heads.current!.setMatrixAt(i, dummy.matrix)
      shoulders.current!.setMatrixAt(i, dummy.matrix)
    })
    current.instanceMatrix.needsUpdate = true
    heads.current.instanceMatrix.needsUpdate = true
    shoulders.current.instanceMatrix.needsUpdate = true
  })
  return <group>
    <instancedMesh ref={instances} args={[mesh.geometry, material, 6]} castShadow/>
    <instancedMesh ref={heads} args={[headGeometry, motifMaterial, 6]}/>
    <instancedMesh ref={shoulders} args={[shoulderGeometry, motifMaterial, 6]}/>
  </group>
}

function CrewKit({ onReady }: { onReady: () => void }) {
  const group = useRef<Group>(null)
  const gap = useRef<Group>(null)
  const ready = useRef<Group>(null)
  const reported = useRef(false)
  useFrame(({ clock, camera, pointer }) => {
    if (!reported.current) { reported.current = true; onReady() }
    const phase = (clock.elapsedTime % 9) / 9
    if (gap.current) {
      gap.current.visible = phase < .84
      gap.current.scale.setScalar(1 + .055 * Math.sin(clock.elapsedTime * 6))
    }
    if (ready.current) {
      const active = phase > .84
      ready.current.scale.setScalar(active ? 1.03 : .91)
      ready.current.traverse(object => {
        if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) {
          object.material.color.set(active ? '#82d6b6' : '#e6b77a')
          object.material.emissive.set(active ? '#388b72' : '#000000')
          object.material.emissiveIntensity = active ? .32 : 0
        }
      })
    }
    if (group.current) group.current.rotation.y = Math.sin(clock.elapsedTime * .35) * .055
    const scroll = Math.min(1, window.scrollY / Math.max(1, window.innerHeight))
    camera.position.x += ((pointer.x * .45 + scroll * 1.1) - camera.position.x) * .015
    camera.position.y += ((10 - scroll * 1.4) - camera.position.y) * .015
    camera.lookAt(0, 0, 0)
  })
  return <group ref={group}>
    <Part name="crew_ring" color="#303b59"/>
    {slots.map(([x, z], i) => <group key={i} position={[x, .2, z]}>
      <Part name="role_slot" color={i === 5 ? '#655064' : '#465772'}/>
      <mesh position={[0, .45, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.12, .055, 8, 48]}/>
        <meshStandardMaterial color={i === 5 ? '#d88077' : '#b7c9cf'} metalness={.36} roughness={.38}/>
      </mesh>
    </group>)}
    {[0, 2, 4].map(i => {
      const [x, z] = slots[i]
      return <Part key={i} name="standby_node" color="#e6ad72" position={[x * 1.42, .44, z * 1.42]}
        rotation={[0, -Math.atan2(z, x), 0]}/>
    })}
    <group ref={gap} position={[slots[5][0], .46, slots[5][1]]}><Part name="gap_marker" color="#e87970"/></group>
    <group ref={ready} position={[0, .28, 0]}><Part name="ready_seal" color="#e6b77a"/></group>
    <Tokens/>
  </group>
}

export default function CrewSceneV2() {
  const { t } = useUi()
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const onContextLost = useCallback((event: Event) => { event.preventDefault(); setFailed(true) }, [])
  useEffect(() => () => canvas.current?.removeEventListener('webglcontextlost', onContextLost), [onContextLost])
  return <div className="scene-wrap" role="img" aria-label={t('heroText')} data-ready={ready}>
    {failed ? <img src="/models/hero-still.webp" alt="" className="hero-fallback"/> : <Canvas
      dpr={[1, 1.5]} camera={{ position: [0, 10, 16], fov: 44 }}
      gl={{ antialias: true, powerPreference: 'low-power' }}
      onCreated={({ gl }) => { canvas.current = gl.domElement; canvas.current.addEventListener('webglcontextlost', onContextLost) }}>
      <color attach="background" args={['#151d34']}/>
      <ambientLight intensity={1.2}/>
      <directionalLight position={[2, 8, 7]} intensity={3.4} castShadow/>
      <Suspense fallback={null}>
        <Environment files="/models/studio.hdr" environmentIntensity={.7}/>
        <CrewKit onReady={() => setReady(true)}/>
        <EffectComposer multisampling={0}><Bloom intensity={.22} luminanceThreshold={1.1} mipmapBlur/></EffectComposer>
      </Suspense>
    </Canvas>}
    {!ready && !failed && <img src="/models/hero-still.webp" alt="" className="scene-poster"/>}
    <div className="scene-caption"><span className="caption-dot"/><span>{t('roleCaption')}</span><span className="caption-dash"/> <span>{t('standbyCaption')}</span></div>
  </div>
}
