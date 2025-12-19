import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// 全局变量
let scene, camera, renderer, composer;
let particles, geometry, material;
let particleCount = 35000; // 增加粒子数量
let positions, targetPositions, initialIdlePositions = [], velocities, colors, sizes;
let currentScale = 1.0;
let targetScale = 1.0;

// 状态管理
const STATES = {
    IDLE: 'IDLE',
    NUM_1: 'NUM_1',
    NUM_2: 'NUM_2',
    NUM_3: 'NUM_3',
    EXPLOSION: 'EXPLOSION',
    TEXT_NEW_YEAR: 'TEXT_NEW_YEAR'
};
let currentState = STATES.IDLE;
let explosionTime = 0;

// 手势相关
let isHandDetected = false;
let detectedFingers = 0;
let pinchDistance = 0;

// 初始化
init();
initParticles();
initMediaPipe();
animate();

function init() {
    scene = new THREE.Scene();
    // 深邃的蓝黑背景
    scene.fog = new THREE.FogExp2(0x000510, 0.0015);
    scene.background = new THREE.Color(0x000205);

    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.z = 60;

    renderer = new THREE.WebGLRenderer({ 
        canvas: document.getElementById('output-canvas'), 
        antialias: false, // Post-processing 通常不需要 MSAA，且为了性能
        powerPreference: "high-performance"
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // 限制像素比以保证性能
    renderer.toneMapping = THREE.ReinhardToneMapping;

    // Post-processing Setup
    const renderScene = new RenderPass(scene, camera);

    // Bloom Pass (发光效果)
    // resolution, strength, radius, threshold
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.5, 0.4, 0.85);
    bloomPass.strength = 2.0; // 发光强度
    bloomPass.radius = 0.5;   // 发光半径
    bloomPass.threshold = 0.1; // 发光阈值

    composer = new EffectComposer(renderer);
    composer.addPass(renderScene);
    composer.addPass(bloomPass);

    window.addEventListener('resize', onWindowResize, false);

    document.getElementById('fullscreen-btn').addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
            }
        }
    });
}

// 生成圆形发光贴图
function createTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext('2d');
    
    // 径向渐变
    const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.2, 'rgba(240, 240, 255, 0.8)');
    gradient.addColorStop(0.5, 'rgba(100, 200, 255, 0.2)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 32);
    
    const texture = new THREE.CanvasTexture(canvas);
    return texture;
}

function initParticles() {
    geometry = new THREE.BufferGeometry();
    positions = new Float32Array(particleCount * 3);
    targetPositions = new Float32Array(particleCount * 3);
    velocities = new Float32Array(particleCount * 3);
    colors = new Float32Array(particleCount * 3);
    sizes = new Float32Array(particleCount);

    generateIdleData();

    const colorPalette = [
        new THREE.Color(0xffffff), // 白
        new THREE.Color(0xaaddff), // 浅蓝
        new THREE.Color(0x00ffff), // 青
        new THREE.Color(0x0055ff), // 深蓝
        new THREE.Color(0x88ccff)  // 天蓝
    ];

    for (let i = 0; i < particleCount; i++) {
        updateIdleParticle(i, 1.0); 
        positions[i * 3] = targetPositions[i * 3];
        positions[i * 3 + 1] = targetPositions[i * 3 + 1];
        positions[i * 3 + 2] = targetPositions[i * 3 + 2];

        // 随机颜色
        const color = colorPalette[Math.floor(Math.random() * colorPalette.length)];
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;

        // 随机大小
        sizes[i] = Math.random() * 1.5 + 0.5;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    // Shader Material for better performance and control over size/color
    // 使用 PointsMaterial 配合 map 也可以，但为了“精致”，我们用贴图
    material = new THREE.PointsMaterial({
        size: 1.0,
        map: createTexture(),
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0.8,
        sizeAttenuation: true
    });

    particles = new THREE.Points(geometry, material);
    scene.add(particles);
}

function generateIdleData() {
    initialIdlePositions = [];
    for (let i = 0; i < particleCount; i++) {
        // 螺旋星云分布 - 增加半径使星云更散开
        const r = Math.random() * 45; 
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 0.1 + Math.random() * 0.3;
        
        initialIdlePositions.push({ r, theta, phi, speed });
    }
}

function updateIdleParticle(i, scale) {
    const data = initialIdlePositions[i];
    const time = Date.now() * 0.0003;
    
    // 复杂的流动效果
    const currentTheta = data.theta + time * data.speed;
    const currentPhi = data.phi + Math.sin(time * 0.5 + i) * 0.1; // 微微波动
    
    // 增加一些动态的散开效果
    const r = data.r * scale * (1 + Math.sin(time * 0.2 + i * 0.01) * 0.05);
    
    const x = r * Math.sin(currentPhi) * Math.cos(currentTheta);
    const y = r * Math.sin(currentPhi) * Math.sin(currentTheta);
    const z = r * Math.cos(currentPhi);
    
    targetPositions[i * 3] = x;
    targetPositions[i * 3 + 1] = y;
    targetPositions[i * 3 + 2] = z;
}

function getPointsFromText(text, fontSize = 100, fontName = 'Arial') {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 512; // 提高分辨率
    canvas.height = 256;
    
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.font = `bold ${fontSize}px "${fontName}"`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const points = [];
    const step = 2; 
    
    for (let y = 0; y < canvas.height; y += step) {
        for (let x = 0; x < canvas.width; x += step) {
            const index = (y * canvas.width + x) * 4;
            if (data[index] > 128) { 
                points.push({
                    x: (x - canvas.width / 2) * 0.12,
                    y: -(y - canvas.height / 2) * 0.12,
                    z: 0
                });
            }
        }
    }
    return points;
}

function morphTo(shapeType, param) {
    let points = [];
    
    if (shapeType === 'TEXT') {
        points = getPointsFromText(param, 100, 'Microsoft YaHei, sans-serif');
    } else if (shapeType === 'NUMBER') {
        points = getPointsFromText(param.toString(), 220, 'Arial Black, sans-serif');
    }

    if (shapeType === 'IDLE') return;

    for (let i = 0; i < particleCount; i++) {
        let p;
        if (i < points.length) {
            p = points[i];
        } else {
            // 多余粒子形成光晕
            const randomPoint = points[Math.floor(Math.random() * points.length)];
            const angle = Math.random() * Math.PI * 2;
            const dist = 2 + Math.random() * 5;
            p = {
                x: randomPoint.x + Math.cos(angle) * dist,
                y: randomPoint.y + Math.sin(angle) * dist,
                z: (Math.random() - 0.5) * 5
            };
        }
        
        targetPositions[i * 3] = p.x;
        targetPositions[i * 3 + 1] = p.y;
        targetPositions[i * 3 + 2] = p.z;
    }
}

function triggerExplosion() {
    if (currentState === STATES.EXPLOSION) return;
    currentState = STATES.EXPLOSION;
    explosionTime = Date.now();
    
    for (let i = 0; i < particleCount; i++) {
        const x = positions[i * 3];
        const y = positions[i * 3 + 1];
        const z = positions[i * 3 + 2];
        
        const len = Math.sqrt(x*x + y*y + z*z) + 0.001;
        const speed = 0.8 + Math.random() * 2.0; // 更猛烈的爆炸
        
        velocities[i * 3] = (x / len) * speed;
        velocities[i * 3 + 1] = (y / len) * speed;
        velocities[i * 3 + 2] = (z / len) * speed;
    }
    
    setTimeout(() => {
        currentState = STATES.TEXT_NEW_YEAR;
        morphTo('TEXT', '新年快乐');
    }, 1500);
}

function initMediaPipe() {
    const videoElement = document.getElementById('input-video');
    // @ts-ignore
    const hands = new Hands({locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
    }});

    hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.7,
        minTrackingConfidence: 0.7
    });

    hands.onResults(onResults);

    // 使用 getUserMedia 替代 Camera Utils 以获得更好的移动端兼容性
    async function startCamera() {
        try {
            const constraints = {
                video: {
                    facingMode: 'user', // 强制使用前置摄像头
                    width: { ideal: 640 },
                    height: { ideal: 480 }
                }
            };
            
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            videoElement.srcObject = stream;
            // 必须手动播放，且在 iOS 上需要 playsinline
            await videoElement.play();
            
            document.getElementById('loading').style.display = 'none';
            processVideo();
        } catch (err) {
            console.error("Camera error:", err);
            alert("无法启动摄像头: " + err.message + "\n请确保使用 HTTPS 或 localhost 访问，并允许摄像头权限。");
            document.getElementById('loading').innerText = "摄像头启动失败";
        }
    }

    async function processVideo() {
        if (videoElement.readyState >= 2) { // HAVE_CURRENT_DATA
            await hands.send({image: videoElement});
        }
        // 使用 requestAnimationFrame 循环处理
        requestAnimationFrame(processVideo);
    }

    startCamera();
}

function onResults(results) {
    const statusEl = document.getElementById('gesture-status');
    
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        isHandDetected = true;
        const landmarks = results.multiHandLandmarks[0];
        
        detectedFingers = countFingers(landmarks);
        
        const thumbTip = landmarks[4];
        const indexTip = landmarks[8];
        const dx = thumbTip.x - indexTip.x;
        const dy = thumbTip.y - indexTip.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        pinchDistance = dist;
        
        // 允许在不同状态间自由切换，除了正在爆炸的过程中
        if (currentState !== STATES.EXPLOSION) {
            if (detectedFingers === 5) {
                if (currentState !== STATES.TEXT_NEW_YEAR) {
                    statusEl.innerText = "手掌张开 - 新年快乐!";
                    triggerExplosion();
                }
            } else if (detectedFingers === 1) {
                statusEl.innerText = "数字 1";
                if (currentState !== STATES.NUM_1) {
                    currentState = STATES.NUM_1;
                    morphTo('NUMBER', 1);
                }
            } else if (detectedFingers === 2) {
                statusEl.innerText = "数字 2";
                if (currentState !== STATES.NUM_2) {
                    currentState = STATES.NUM_2;
                    morphTo('NUMBER', 2);
                }
            } else if (detectedFingers === 3) {
                statusEl.innerText = "数字 3";
                if (currentState !== STATES.NUM_3) {
                    currentState = STATES.NUM_3;
                    morphTo('NUMBER', 3);
                }
            } else if (detectedFingers === 0) {
                statusEl.innerText = "星云控制模式";
                if (currentState !== STATES.IDLE) {
                    currentState = STATES.IDLE;
                }
                
                let scale = (pinchDistance - 0.02) * 10; 
                if (scale < 0.5) scale = 0.5;
                if (scale > 3.0) scale = 3.0;
                targetScale = scale;
            } else {
                // 其他手势回到 IDLE
                if (currentState !== STATES.IDLE && currentState !== STATES.TEXT_NEW_YEAR) {
                    currentState = STATES.IDLE;
                }
            }
        }

    } else {
        isHandDetected = false;
        statusEl.innerText = "未检测到手";
        targetScale = 1.0;
        // 如果手离开了，且不是在显示文字或爆炸，则回到 IDLE
        if (currentState !== STATES.TEXT_NEW_YEAR && currentState !== STATES.EXPLOSION) {
            currentState = STATES.IDLE;
        }
    }
}

function countFingers(landmarks) {
    let count = 0;
    if (landmarks[8].y < landmarks[6].y) count++;
    if (landmarks[12].y < landmarks[10].y) count++;
    if (landmarks[16].y < landmarks[14].y) count++;
    if (landmarks[20].y < landmarks[18].y) count++;
    if (landmarks[4].x < landmarks[3].x) { 
         const p4 = landmarks[4];
         const p3 = landmarks[3];
         const p5 = landmarks[5]; 
         const dTip = Math.hypot(p4.x - p5.x, p4.y - p5.y);
         const dIp = Math.hypot(p3.x - p5.x, p3.y - p5.y);
         if (dTip > dIp) count++;
    }
    return count;
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    requestAnimationFrame(animate);

    currentScale += (targetScale - currentScale) * 0.1;

    const positionsArray = geometry.attributes.position.array;
    
    if (currentState === STATES.IDLE) {
        for (let i = 0; i < particleCount; i++) {
            updateIdleParticle(i, currentScale);
        }
    }

    for (let i = 0; i < particleCount; i++) {
        const ix = i * 3;
        const iy = i * 3 + 1;
        const iz = i * 3 + 2;

        if (currentState === STATES.EXPLOSION) {
            positionsArray[ix] += velocities[ix];
            positionsArray[iy] += velocities[iy];
            positionsArray[iz] += velocities[iz];
            
            velocities[ix] *= 0.96; // 稍微增加阻力
            velocities[iy] *= 0.96;
            velocities[iz] *= 0.96;
            velocities[iy] -= 0.015; 
            
        } else {
            const lerpSpeed = 0.08;
            positionsArray[ix] += (targetPositions[ix] - positionsArray[ix]) * lerpSpeed;
            positionsArray[iy] += (targetPositions[iy] - positionsArray[iy]) * lerpSpeed;
            positionsArray[iz] += (targetPositions[iz] - positionsArray[iz]) * lerpSpeed;
        }
    }
    
    geometry.attributes.position.needsUpdate = true;
    
    scene.rotation.y += 0.001; // 缓慢旋转整个场景

    // 使用 composer 替代 renderer
    composer.render();
}
