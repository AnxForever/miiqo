import {
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  OrthographicCamera,
  Scene,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";

/** 上半部收窄，下半部保留饱满的脸颊。在曲面上直接绘制腮红和耳心，转头时跟着形体走。 */
function plush(part: "face" | "left" | "right") {
  const shape = new SphereGeometry(1, 96, 64);
  const points = shape.getAttribute("position");
  const colors: number[] = [];
  const milk = new Color("#fffdfb");
  const blush = new Color("#ff8f9a");
  const pink = new Color("#ff94ab");
  const color = new Color();
  const point = new Vector3();
  for (let i = 0; i < points.count; i++) {
    const { x, y, z } = point.fromBufferAttribute(points, i);
    color.copy(milk);
    if (part === "face") {
      const cheek = ((Math.abs(x) - 0.63) / 0.177) ** 2 + ((y + 0.273) / 0.155) ** 2;
      if (z > 0) color.lerp(blush, 0.94 * Math.exp(-(cheek ** 2)));
      points.setXYZ(i, x * (0.865 - 0.138 * y), y * (0.69 + 0.013 * y - 0.066 * y ** 2), z * 0.7);
    } else {
      // 让截面随耳尖弯曲，避免把一只圆耳拉成尖角。
      const fold = part === "right" ? (y + 1) / 2 : 0;
      const bend = 1.08 * fold ** 2;
      const width = x * 0.228;
      const inset = (x / 0.59) ** 2 + ((y - 0.04) / 0.76) ** 2;
      if (z > 0) color.lerp(pink, Math.min(1, Math.max(0, (1.1 - inset) * 4)));
      color.multiplyScalar(1 - 0.48 * Math.max(0, 0.15 - y));
      points.setXYZ(
        i,
        width * Math.cos(bend) + fold ** 3 * 0.31,
        0.42 + y * 0.51 - fold ** 4 * 0.156 - width * Math.sin(bend),
        z * 0.17 + fold ** 3 * 0.116,
      );
    }
    colors.push(color.r, color.g, color.b);
  }
  shape.setAttribute("color", new Float32BufferAttribute(colors, 3));
  shape.computeVertexNormals();
  return new Mesh(
    shape,
    new MeshPhongMaterial({ vertexColors: true, shininess: 14, specular: 0x262331 }),
  );
}

/** 右耳的四角星发夹，和星空、生成按钮上的星芒呼应。 */
function starClip() {
  const star = new Shape();
  star.moveTo(0, 0.145);
  star.quadraticCurveTo(0.03, 0.035, 0.132, 0);
  star.quadraticCurveTo(0.03, -0.035, 0, -0.145);
  star.quadraticCurveTo(-0.03, -0.035, -0.132, 0);
  star.quadraticCurveTo(-0.03, 0.035, 0, 0.145);
  const clip = new Mesh(
    new ExtrudeGeometry(star, {
      depth: 0.025,
      bevelThickness: 0.03,
      bevelSize: 0.027,
      bevelSegments: 4,
      curveSegments: 5,
    }),
    new MeshPhongMaterial({ color: 0xffa61b, specular: 0xffe6ab, shininess: 24 }),
  );
  clip.position.set(0.542, 0.466, 0.303);
  clip.rotation.set(-0.15, 0.14, -0.23);
  return clip;
}

/** 小尺寸正交相机保持侧栏图标的轮廓和大小。每次只在表情或视线变化时绘制一帧。 */
function createRabbit(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!gl) return;
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  const camera = new OrthographicCamera(-1.06, 1.06, 1.06, -1.06, 0.1, 10);
  camera.position.z = 4;
  const scene = new Scene();
  const key = new DirectionalLight(0xfff5ea, 1.38);
  key.position.set(-3, 4, 3.6);
  const rim = new DirectionalLight(0xf3ebff, 1.25);
  rim.position.set(3, 2, -2);
  const bounce = new DirectionalLight(0xfff5e5, 0.56);
  bounce.position.set(0.2, -0.6, 3);
  scene.add(new HemisphereLight(0xf3f2ff, 0xd8ceff, 2.06), key, rim, bounce);

  const bunny = new Group();
  bunny.position.y = -0.315;
  scene.add(bunny);
  const left = new Group();
  const right = new Group();
  left.position.set(-0.32, 0.35, -0.13);
  right.position.set(0.32, 0.35, -0.13);
  left.add(plush("left"));
  right.add(plush("right"));
  bunny.add(plush("face"), left, right, starClip());

  const ink = new MeshBasicMaterial({ color: 0x30203e });
  const white = new MeshBasicMaterial({ color: 0xffffff });
  const sphere = new SphereGeometry(1, 24, 16);
  function eye(side: number) {
    const pivot = new Group();
    pivot.position.set(0.335 * side, -0.037, 0.644);
    pivot.rotation.y = side * 0.27;
    const iris = new Mesh(sphere, ink);
    iris.scale.set(0.12, 0.148, 0.065);
    const glint = new Mesh(sphere, white);
    glint.scale.setScalar(0.038);
    glint.position.set(-0.035, 0.047, 0.057);
    const speck = new Mesh(sphere, white);
    speck.scale.setScalar(0.015);
    speck.position.set(0.045, -0.054, 0.055);
    const open = new Group();
    open.add(iris, glint, speck);
    // 闭眼时切换成弯弯的笑眼，避免高光被压成亮线。
    const lid = new CatmullRomCurve3([
      new Vector3(-0.107, -0.016, 0.034),
      new Vector3(0, 0.038, 0.039),
      new Vector3(0.107, -0.016, 0.034),
    ]);
    const closed = new Mesh(new TubeGeometry(lid, 18, 0.026, 8, false), ink);
    pivot.add(open, closed);
    bunny.add(pivot);
    return (amount: number) => {
      closed.visible = amount > 0.75;
      open.visible = !closed.visible;
      open.scale.y = 1 - amount;
    };
  }
  const blinkLeft = eye(-1);
  const blinkRight = eye(1);
  const smile = new CatmullRomCurve3([
    new Vector3(-0.125, -0.156, 0.68),
    new Vector3(-0.103, -0.189, 0.676),
    new Vector3(-0.059, -0.194, 0.676),
    new Vector3(0, -0.144, 0.69),
    new Vector3(0.059, -0.194, 0.676),
    new Vector3(0.103, -0.189, 0.676),
    new Vector3(0.125, -0.156, 0.68),
  ]);
  bunny.add(new Mesh(new TubeGeometry(smile, 30, 0.026, 8, false), ink));
  for (const end of [0, 1]) {
    const tip = new Mesh(sphere, ink);
    tip.position.copy(smile.getPoint(end));
    tip.scale.setScalar(0.026);
    bunny.add(tip);
  }
  const nose = new Mesh(sphere, ink);
  nose.scale.set(0.044, 0.033, 0.03);
  nose.position.set(0, -0.123, 0.691);
  bunny.add(nose);

  return {
    draw(
      x: number,
      y: number,
      tilt: number,
      earL: number,
      earR: number,
      blink: number,
      wink: number,
    ) {
      bunny.rotation.set(y * 0.16, x * 0.29, 0.047 + tilt, "YXZ");
      left.rotation.z = 0.185 + earL * 0.34;
      right.rotation.z = -0.14 + earR * 0.35;
      blinkLeft(blink);
      blinkRight(Math.max(blink, wink));
      renderer.render(scene, camera);
    },
    dispose() {
      bunny.traverse((node) => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          node.material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}

/** 闲置时只在下一次眨眼或抖耳时唤醒；视线跟随仅监听侧栏顶端。 */
export function animateRabbit(canvas: HTMLCanvasElement, trigger: HTMLElement) {
  const rabbit = createRabbit(canvas);
  if (!rabbit) return;
  const { draw, dispose } = rabbit;
  let contextLost = false;
  const header = trigger.closest<HTMLElement>('[data-sidebar="header"]') ?? trigger;
  let frame = 0;
  let rest = 0;
  let x = 0;
  let y = 0;
  let aimX = 0;
  let aimY = 0;
  let last = performance.now();
  let start = last;
  let greeting = trigger.matches(":hover, :focus-visible");
  let curious = true;

  function pause() {
    cancelAnimationFrame(frame);
    window.clearTimeout(rest);
    frame = 0;
  }

  function wake() {
    if (!frame && !document.hidden && !contextLost) {
      window.clearTimeout(rest);
      frame = requestAnimationFrame(paint);
    }
  }

  function idle() {
    curious = !curious;
    greeting = false;
    start = performance.now();
    wake();
  }

  function greet() {
    greeting = true;
    start = performance.now();
    wake();
  }

  function look(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    const box = canvas.getBoundingClientRect();
    aimX = Math.tanh((event.clientX - box.left - box.width / 2) / 34);
    aimY = Math.tanh((event.clientY - box.top - box.height / 2) / 25);
    wake();
  }

  function reset() {
    aimX = 0;
    aimY = 0;
    wake();
  }

  function paint(now: number) {
    frame = 0;
    const follow = 1 - Math.exp(-Math.max(0, Math.min(now - last, 65)) / 90);
    last = now;
    x += (aimX - x) * follow;
    y += (aimY - y) * follow;

    // 先侧头再眨眼。双耳比头部晚回落，第二下回弹更小。
    const time = Math.max(0, (now - start) / 1000);
    const pulse = (center: number, width: number) => Math.exp(-(((time - center) / width) ** 2));
    const lean = pulse(0.38, 0.23);
    const flick = (delay: number) =>
      pulse(0.19 + delay, 0.117) -
      pulse(0.42 + delay, 0.106) * 0.48 +
      pulse(0.6 + delay, 0.112) * 0.2;
    const glance = curious && !greeting ? lean : 0;
    const blink = greeting ? 0 : pulse(0.49, 0.072);
    const wink = greeting ? Math.min(1, pulse(0.37, 0.125) * 1.4) : 0;
    const tilt = (greeting ? -0.24 * lean : 0.13 * glance) - x * 0.085;
    draw(
      x + (1 - Math.abs(x)) * glance * 0.53,
      y,
      tilt,
      flick(0) * (greeting ? 1 : 0.66),
      flick(0.092) * (greeting ? 1 : 0.56),
      blink,
      wink,
    );
    if (!canvas.hasAttribute("data-ready")) canvas.dataset.ready = "";

    if (time < 0.98 || Math.abs(x - aimX) + Math.abs(y - aimY) > 0.002) {
      wake();
    } else {
      rest = window.setTimeout(idle, curious ? 2900 : 4100);
    }
  }

  function visibility() {
    if (document.hidden) pause();
    else reset();
  }

  function lost() {
    contextLost = true;
    pause();
    canvas.removeAttribute("data-ready");
  }

  function restored() {
    contextLost = false;
    reset();
  }

  trigger.addEventListener("pointerenter", greet);
  trigger.addEventListener("focus", greet);
  header.addEventListener("pointermove", look);
  header.addEventListener("pointerleave", reset);
  document.addEventListener("visibilitychange", visibility);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  wake();

  return () => {
    lost();
    trigger.removeEventListener("pointerenter", greet);
    trigger.removeEventListener("focus", greet);
    header.removeEventListener("pointermove", look);
    header.removeEventListener("pointerleave", reset);
    document.removeEventListener("visibilitychange", visibility);
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
    dispose();
  };
}
