// The 3D view. It knows nothing about the server: it draws a model and its pins.
import { AdaptiveDpr, Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CommentActions } from "./CommentActions";

/** Where a comment is stuck: a part of the model, and a point measured from that part. */
export type Anchor = { node_name: string; position: [number, number, number] };
export type Pin = Anchor & { id: string; label: string; note?: { text: string; by: string; mine: boolean } };
export type Section = { axis: "off" | "x" | "y" | "z"; keep: number }; // keep: 0 to 100 percent

type Controls = { target: THREE.Vector3; enableDamping: boolean; update: () => void };

/** The view glides on after a drag; this ends the glide so a new position holds. */
function stop_glide(controls: Controls) {
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = true;
}

type Props = {
  model: THREE.Group;
  pins: Pin[];
  selected?: string;
  /** changes whenever the camera should move again */
  focus: number;
  /** changes whenever the whole model should be framed again */
  fit: number;
  section: Section;
  measure: number;
  on_pick?: (anchor: Anchor) => void;
  on_select: (id: string) => void;
  /** a click in the view that is not on a dot */
  on_close: () => void;
  on_edit: (id: string) => void;
  on_delete: (id: string) => void;
  on_ready: () => void;
  on_fps: (fps: number) => void;
};

// a pin survives camera moves because it is stored relative to its part, not to the screen
function world_of(model: THREE.Group, anchor: Anchor) {
  const node = model.getObjectByName(anchor.node_name);
  return node ? node.localToWorld(new THREE.Vector3(...anchor.position)) : null;
}

function Contents({ model, pins, selected, focus, fit, section, measure, on_pick, on_select, on_close, on_edit, on_delete, on_ready, on_fps }: Props) {
  const { camera, gl, scene, invalidate } = useThree();
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  const box = useMemo(() => {
    model.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(model);
  }, [model]);
  const sphere = useMemo(() => box.getBoundingSphere(new THREE.Sphere()), [box]);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(-1, 0, 0), Infinity), []);
  const move = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const spin = useRef<{ frames: number; started: number } | null>(null);
  // pins wait for the first frame: labels made before the canvas has started up are lost
  const [started, set_started] = useState(false);

  // soft light from all round, made in the browser: nothing is downloaded from outside
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    invalidate();
    return () => {
      scene.environment = null;
      environment.dispose();
      generator.dispose();
    };
  }, [gl, scene, invalidate]);

  useEffect(() => {
    const { axis, keep } = section;
    plane.normal.set(axis === "x" ? -1 : 0, axis === "y" ? -1 : 0, axis === "z" ? -1 : 0);
    plane.constant = axis === "off" ? Infinity : box.min[axis] + ((box.max[axis] - box.min[axis]) * keep) / 100;
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of [object.material].flat()) {
        material.clippingPlanes = axis === "off" ? null : [plane];
        material.side = THREE.DoubleSide; // so a cut part shows its inside
        material.needsUpdate = true;
      }
    });
    invalidate();
  }, [model, box, plane, section, invalidate]);

  // fit to view: far enough that the whole model is inside the camera's angle
  useEffect(() => {
    if (!controls) return;
    const lens = camera as THREE.PerspectiveCamera;
    const angle = THREE.MathUtils.degToRad(lens.fov) / 2;
    const distance = sphere.radius / Math.sin(angle);
    lens.near = sphere.radius / 100;
    lens.far = sphere.radius * 100;
    lens.updateProjectionMatrix();
    stop_glide(controls);
    lens.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, 0.8, 1).normalize(), distance);
    controls.target.copy(sphere.center);
    controls.update();
    move.current = null;
    invalidate();
  }, [fit, controls, camera, sphere, invalidate]);

  // selecting a comment turns the camera to face its pin
  useEffect(() => {
    const pin = pins.find((p) => p.id === selected);
    const point = pin && world_of(model, pin);
    if (!point) return;
    if (controls) stop_glide(controls);
    const away = point.clone().sub(sphere.center).normalize();
    // the camera goes round to the pin's side, but keeps turning about the model's centre:
    // turning about the pin itself left every later drag stuck on it
    const distance = point.distanceTo(sphere.center) + sphere.radius * 1.2;
    move.current = { target: sphere.center.clone(), position: sphere.center.clone().addScaledVector(away, distance) };
    invalidate();
    // only a new selection moves the camera, not a refreshed list of pins
  }, [focus]);

  useEffect(() => {
    if (!measure) return;
    spin.current = { frames: 0, started: performance.now() };
    invalidate();
  }, [measure, invalidate]);

  useFrame(() => {
    if (!started) {
      set_started(true);
      on_ready();
      invalidate();
    }
    if (!controls) return;
    if (move.current) {
      // swing round the model: a straight line to the far side would pass through it
      const offset = camera.position.clone().sub(controls.target);
      const goal = move.current.position.clone().sub(move.current.target);
      const turn = new THREE.Quaternion().setFromUnitVectors(offset.clone().normalize(), goal.clone().normalize());
      offset.applyQuaternion(new THREE.Quaternion().slerp(turn, 0.15));
      offset.setLength(THREE.MathUtils.lerp(offset.length(), goal.length(), 0.15));
      controls.target.lerp(move.current.target, 0.15);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      if (camera.position.distanceTo(move.current.position) < sphere.radius / 200) move.current = null;
      invalidate();
    }
    if (spin.current) {
      // one full turn over three seconds, drawing every frame
      const passed = performance.now() - spin.current.started;
      spin.current.frames++;
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(camera.up, (Math.PI * 2) / 180);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      if (passed >= 3000) {
        on_fps(Math.round((spin.current.frames / passed) * 1000));
        spin.current = null;
      }
      invalidate();
    }
  });

  function pick(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation();
    if (event.delta > 4) return; // a drag is a camera move, not a click
    // with a comment open, a click only closes it
    if (selected && selected !== "draft") return on_close();
    if (!on_pick) return;
    // the nearest surface that has not been cut away
    const hit = event.intersections.find((i) => plane.distanceToPoint(i.point) >= 0);
    if (!hit) return;
    let node: THREE.Object3D = hit.object;
    while (!node.name && node.parent) node = node.parent;
    on_pick({ node_name: node.name, position: node.worldToLocal(hit.point.clone()).toArray() });
  }

  return (
    <>
      <primitive object={model} onClick={pick} />
      {started && pins.map((pin) => {
        const point = world_of(model, pin);
        return (
          point && (
            <Html key={pin.id} position={point} center zIndexRange={pin.id === selected ? [30, 20] : [10, 0]}>
              {/* a click here must not also count as a click on the model behind */}
              <div className="pin-holder" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                <button className="pin" aria-pressed={pin.id === selected} aria-label={`Pin ${pin.label}`} onClick={() => on_select(pin.id)}>
                  {pin.label}
                </button>
                {pin.id === selected && pin.note && (
                  <div className="bubble" role="note">
                    <p>{pin.note.text}</p>
                    <small>{pin.note.by}</small>
                    {pin.note.mine && (
                      <CommentActions on_edit={() => on_edit(pin.id)} on_delete={() => on_delete(pin.id)} />
                    )}
                  </div>
                )}
              </div>
            </Html>
          )
        );
      })}
    </>
  );
}

/**
 * Draws only when something changes, and is not redrawn by the comment list or
 * upload status around it (memo). While the camera moves, resolution drops.
 */
export const Scene = memo(function Scene(props: Props) {
  return (
    <Canvas onPointerMissed={props.on_close} frameloop="demand" dpr={[1, 2]} performance={{ min: 0.5 }} gl={{ localClippingEnabled: true, antialias: true }}>
      <Contents {...props} />
      <OrbitControls makeDefault regress />
      <AdaptiveDpr />
    </Canvas>
  );
});
