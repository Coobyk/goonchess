package com.coobyk.goonchess

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

private data class ConfettiParticle(
    val x: Float,
    val y: Float,
    val vx: Float,
    val vy: Float,
    val width: Float,
    val height: Float,
    val rotation: Float,
    val rotationSpeed: Float,
    val color: Color,
)

private val ConfettiColors = listOf(
    Color(0xFFF59E0B), Color(0xFFFBBF24), Color(0xFFF97316), Color(0xFFEF4444),
    Color(0xFFEC4899), Color(0xFF8B5CF6), Color(0xFF3B82F6), Color(0xFF22C55E), Color(0xFFF8FAFC),
)

private fun confettiParticles(teamColor: Color?): List<ConfettiParticle> {
    val colors = if (teamColor == null) ConfettiColors else listOf(teamColor) + ConfettiColors
    val particles = mutableListOf<ConfettiParticle>()
    fun cannon(left: Boolean, count: Int) {
        repeat(count) {
            val angle = (if (left) -Math.PI / 3 else -Math.PI * 2 / 3) + (Random.nextFloat() - .5f) * .5f
            val speed = (12 + Random.nextFloat() * 12) / 420f
            particles += ConfettiParticle(
                x = if (left) .08f else .92f,
                y = .92f,
                vx = (cos(angle) * speed).toFloat(),
                vy = (sin(angle) * speed).toFloat(),
                width = 6 + Random.nextFloat() * 6,
                height = 8 + Random.nextFloat() * 8,
                rotation = Random.nextFloat() * 360f,
                rotationSpeed = (Random.nextFloat() - .5f) * 24f,
                color = colors.random(),
            )
        }
    }
    cannon(true, 55)
    cannon(false, 55)
    repeat(45) {
        particles += ConfettiParticle(
            x = .2f + Random.nextFloat() * .6f,
            y = -.05f - Random.nextFloat() * .2f,
            vx = (Random.nextFloat() - .5f) * .006f,
            vy = .004f + Random.nextFloat() * .006f,
            width = 5 + Random.nextFloat() * 5,
            height = 7 + Random.nextFloat() * 8,
            rotation = Random.nextFloat() * 360f,
            rotationSpeed = (Random.nextFloat() - .5f) * 18f,
            color = colors.random(),
        )
    }
    return particles
}

@Composable
fun WinConfetti(winner: String?, teamColor: Color?) {
    if (winner == null || winner == "draw") return
    val particles = remember(winner) { confettiParticles(teamColor) }
    var frame by remember(winner) { mutableIntStateOf(0) }
    LaunchedEffect(winner) {
        while (frame < 250) {
            androidx.compose.runtime.withFrameNanos { }
            frame += 1
        }
    }
    Canvas(Modifier.fillMaxSize()) {
        val alpha = (1f - frame / 250f).coerceIn(0f, 1f)
        particles.forEach { particle ->
            val age = frame.toFloat()
            val x = (particle.x + particle.vx * age) * size.width
            val gravity = .0000035f * age * age
            val y = (particle.y + particle.vy * age + gravity) * size.height
            if (y < size.height + 60f) {
                rotate(particle.rotation + particle.rotationSpeed * age / 12f, pivot = Offset(x, y)) {
                    drawRect(
                        color = particle.color,
                        topLeft = Offset(x - particle.width / 2, y - particle.height / 2),
                        size = Size(particle.width, particle.height),
                        alpha = alpha,
                    )
                }
            }
        }
    }
}
