package uz.jarvis.os;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;

/** Clips another app's icon to a rounded square, with a soft shadow underneath. */
final class Rounded extends Drawable {
    private final Drawable icon;
    private final Paint shadow = new Paint(Paint.ANTI_ALIAS_FLAG);

    Rounded(Drawable icon) {
        this.icon = icon;
        shadow.setColor(0x2E000000);
    }

    @Override
    public void draw(Canvas canvas) {
        Rect bounds = getBounds();
        float radius = bounds.width() * 0.26f;

        RectF shadowBox = new RectF(bounds);
        shadowBox.offset(0, bounds.height() * 0.045f);
        canvas.drawRoundRect(shadowBox, radius, radius, shadow);

        Path clip = new Path();
        clip.addRoundRect(new RectF(bounds), radius, radius, Path.Direction.CW);
        canvas.save();
        canvas.clipPath(clip);
        icon.setBounds(bounds);
        icon.draw(canvas);
        canvas.restore();
    }

    @Override public void setAlpha(int alpha) { icon.setAlpha(alpha); }
    @Override public void setColorFilter(ColorFilter filter) { icon.setColorFilter(filter); }
    @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
}
