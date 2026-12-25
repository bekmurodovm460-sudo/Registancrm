package uz.jarvis.os;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.wallpaper.WallpaperService;
import android.view.SurfaceHolder;

/** Live wallpaper: the Registan logo with rotating arcs. */
public class CoreWallpaper extends WallpaperService {
    @Override
    public Engine onCreateEngine() {
        return new CoreEngine();
    }

    private final class CoreEngine extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Runnable frame = this::draw;
        private boolean visible;
        private final Drawable logo = getDrawable(R.drawable.logo);

        @Override
        public void onVisibilityChanged(boolean isVisible) {
            visible = isVisible;
            handler.removeCallbacks(frame);
            if (visible) draw();
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            handler.removeCallbacks(frame);
        }

        private void draw() {
            SurfaceHolder holder = getSurfaceHolder();
            Canvas canvas = holder.lockCanvas();
            if (canvas != null) {
                try {
                    paintCore(canvas);
                } finally {
                    holder.unlockCanvasAndPost(canvas);
                }
            }
            handler.removeCallbacks(frame);
            if (visible) handler.postDelayed(frame, 40);
        }

        private void paintCore(Canvas canvas) {
            long time = SystemClock.uptimeMillis();
            int w = canvas.getWidth(), h = canvas.getHeight();
            float cx = w / 2f;
            float cy = h / 2f;
            float unit = w / 10f;

            paint.setShader(new LinearGradient(0, 0, w * 0.4f, h,
                    Color.parseColor("#FF8A52"), Color.parseColor("#D9461A"), Shader.TileMode.CLAMP));
            canvas.drawRect(0, 0, w, h, paint);
            paint.setShader(null);

            float glowR = unit * 2.4f;
            paint.setShader(new RadialGradient(cx, cy, glowR,
                    new int[] {0x4DFFFFFF, 0x00FFFFFF}, new float[] {0f, 1f}, Shader.TileMode.CLAMP));
            canvas.drawCircle(cx, cy, glowR, paint);
            paint.setShader(null);
            paint.setColor(Color.WHITE);

            int half = Math.round(unit * (1.5f + 0.08f * (float) Math.sin(time / 600.0)));
            logo.setBounds((int) cx - half, (int) cy - half, (int) cx + half, (int) cy + half);
            logo.draw(canvas);

            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(unit / 12);
            for (int i = 1; i <= 3; i++) {
                float radius = unit * (1.2f + i * 0.8f);
                float start = (time / (20f * i) * (i % 2 == 0 ? -1 : 1)) % 360;
                RectF box = new RectF(cx - radius, cy - radius, cx + radius, cy + radius);
                paint.setAlpha(200 - i * 45);
                canvas.drawArc(box, start, 110, false, paint);
                canvas.drawArc(box, start + 180, 70, false, paint);
            }
        }
    }
}
