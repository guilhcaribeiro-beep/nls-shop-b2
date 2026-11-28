const backgroundCanvas = document.getElementById('bg');

const savedTheme = localStorage.getItem('nls-theme') || 'dark';
document.body.classList.toggle('theme-light', savedTheme === 'light');
document.body.classList.toggle('theme-dark', savedTheme !== 'light');

if (backgroundCanvas) {
    const ctx = backgroundCanvas.getContext('2d');
    const pointer = { x: null, y: null };
    let particles = [];
    let lastTime = null;
    let animationFrame = null;
    let lightTheme = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const glow = document.createElement('canvas');
    glow.width = glow.height = 64;
    const glowContext = glow.getContext('2d');

    function updateTheme() {
        lightTheme = document.body.classList.contains('theme-light');
        glowContext.clearRect(0, 0, 64, 64);
        const gradient = glowContext.createRadialGradient(32, 32, 0, 32, 32, 32);
        gradient.addColorStop(0, lightTheme ? 'rgba(0,0,0,0.12)' : 'rgba(80,140,255,0.45)');
        gradient.addColorStop(1, 'rgba(80,140,255,0)');
        glowContext.fillStyle = gradient;
        glowContext.fillRect(0, 0, 64, 64);
        if (reducedMotion.matches && !document.hidden) renderBackground(0);
    }

    function isLightTheme() {
        return lightTheme;
    }

    function setCanvasSize() {
        backgroundCanvas.width = window.innerWidth;
        backgroundCanvas.height = window.innerHeight;
    }

    class BackgroundParticle {
        constructor(x, y) {
            this.x = x;
            this.y = y;
            this.size = Math.random() * 1.8 + 0.4;
            this.vx = (Math.random() - 0.5) * 0.35;
            this.vy = (Math.random() - 0.5) * 0.35;
        }

        draw() {
            const radius = isLightTheme() ? 8 : 18;
            ctx.drawImage(glow, this.x - radius, this.y - radius, radius * 2, radius * 2);
            ctx.beginPath();
            ctx.fillStyle = isLightTheme() ? 'rgba(18,24,38,0.76)' : 'rgba(255,255,255,0.9)';
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }

        update(step) {
            this.x += this.vx * step;
            this.y += this.vy * step;

            if (pointer.x !== null && pointer.y !== null) {
                const dx = this.x - pointer.x;
                const dy = this.y - pointer.y;
                const distance = dx * dx + dy * dy;

                if (distance < 110 * 110) {
                    this.x += dx / 35 * step;
                    this.y += dy / 35 * step;
                }
            }

            if (this.x < 0 || this.x > backgroundCanvas.width) {
                this.vx *= -1;
            }

            if (this.y < 0 || this.y > backgroundCanvas.height) {
                this.vy *= -1;
            }
        }
    }

    function createBackgroundParticles() {
        particles = [];
        const total = window.innerWidth < 780 ? 70 : 120;

        for (let index = 0; index < total; index += 1) {
            particles.push(
                new BackgroundParticle(
                    Math.random() * backgroundCanvas.width,
                    Math.random() * backgroundCanvas.height
                )
            );
        }
    }

    function renderBackground(step) {
        ctx.clearRect(0, 0, backgroundCanvas.width, backgroundCanvas.height);

        particles.forEach((particle) => {
            particle.update(step);
            particle.draw();
        });

        for (let index = 0; index < particles.length; index += 1) {
            for (let next = index + 1; next < particles.length; next += 1) {
                const dx = particles[index].x - particles[next].x;
                const dy = particles[index].y - particles[next].y;
                const distanceSquared = dx * dx + dy * dy;

                if (distanceSquared > 120 * 120) {
                    continue;
                }

                const distance = Math.sqrt(distanceSquared);
                ctx.beginPath();
                ctx.moveTo(particles[index].x, particles[index].y);
                ctx.lineTo(particles[next].x, particles[next].y);
                ctx.strokeStyle = isLightTheme()
                    ? `rgba(0, 0, 0, ${0.12 - distance / 1200})`
                    : `rgba(255, 196, 77, ${0.14 - distance / 1100})`;
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }

    }

    function animateBackground(time) {
        animationFrame = null;
        if (document.hidden || reducedMotion.matches) return;
        const step = lastTime === null ? 0 : Math.min((time - lastTime) / (1000 / 60), 2);
        lastTime = time;
        renderBackground(step);
        animationFrame = requestAnimationFrame(animateBackground);
    }

    function resumeBackground() {
        if (animationFrame !== null) cancelAnimationFrame(animationFrame);
        animationFrame = null;
        lastTime = null;
        if (document.hidden) return;
        renderBackground(0);
        if (!reducedMotion.matches) animationFrame = requestAnimationFrame(animateBackground);
    }

    window.addEventListener('mousemove', (event) => {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
    });

    window.addEventListener('mouseleave', () => {
        pointer.x = null;
        pointer.y = null;
    });

    window.addEventListener('resize', () => {
        setCanvasSize();
        createBackgroundParticles();
        resumeBackground();
    });

    setCanvasSize();
    createBackgroundParticles();
    updateTheme();
    new MutationObserver(updateTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', resumeBackground);
    reducedMotion.addEventListener('change', resumeBackground);
    resumeBackground();
}
