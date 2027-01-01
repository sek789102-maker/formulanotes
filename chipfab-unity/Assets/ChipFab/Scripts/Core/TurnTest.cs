using UnityEngine;

namespace ChipFab
{
    /// <summary>ใช้เฉพาะขั้นที่ 1: หันกล้องช้าๆ เพราะการหันคือจังหวะที่เกมมือถือแลคง่ายที่สุด ขั้นที่ 2 จะเปลี่ยนเป็นคนเดินจริง</summary>
    public sealed class TurnTest : MonoBehaviour
    {
        [SerializeField] float degreesPerSecond = 25f;

        void Update() => transform.Rotate(0f, degreesPerSecond * Time.deltaTime, 0f, Space.World);
    }
}
