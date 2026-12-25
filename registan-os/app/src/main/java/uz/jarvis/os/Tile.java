package uz.jarvis.os;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;

/** Rounded gradient icon with one symbol, for the built-in apps. */
final class Tile extends Drawable {
    private final String glyph;
    private final int from, to;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    Tile(String glyph, int from, int to) {
        this.glyph = glyph;
        this.from = from;
        this.to = to;
    }

    @Override
    public void draw(Canvas canvas) {
        RectF box = new RectF(getBounds());
        float radius = box.width() * 0.26f;

        paint.setShader(null);
        paint.setColor(0x24000000);
        RectF shadow = new RectF(box);
        shadow.offset(0, box.height() * 0.04f);
        canvas.drawRoundRect(shadow, radius, radius, paint);

        // A faint gradient, not a bright cartoon fill.
        paint.setShader(new LinearGradient(0, box.top, 0, box.bottom, from, to, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(box, radius, radius, paint);
        paint.setShader(null);

        paint.setColor(0xDBFFFFFF);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setTextSize(box.width() * 0.46f);
        canvas.drawText(glyph, box.centerX(), box.centerY() - (paint.ascent() + paint.descent()) / 2, paint);
    }

    @Override public void setAlpha(int alpha) { paint.setAlpha(alpha); }
    @Override public void setColorFilter(ColorFilter filter) { paint.setColorFilter(filter); }
    @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
}
